import fs from 'node:fs';
import path from 'node:path';

interface Args {
  base: string;
  checkDist: boolean;
}

function parseArgs(argv: string[]): Args {
  let base = '/';
  let checkDist = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--check-dist') {
      checkDist = true;
    } else if (arg === '--base') {
      const next = argv[i + 1];
      if (!next) {
        throw new Error('Missing value for --base');
      }
      base = next;
      i += 1;
    } else if (arg.startsWith('--base=')) {
      base = arg.slice('--base='.length);
    }
  }

  if (!base.startsWith('/')) base = `/${base}`;
  if (!base.endsWith('/')) base = `${base}/`;
  return { base, checkDist };
}

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

/**
 * Checks exact case-sensitive existence of a relative path inside rootDir.
 * Returns 'file', 'dir', or 'missing'.
 */
function existsExactCase(rootDir: string, relPosix: string): 'file' | 'dir' | 'missing' {
  const parts = relPosix.split('/').filter(Boolean);
  let current = rootDir;

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (!fs.existsSync(current)) return 'missing';
    const entries = fs.readdirSync(current);
    if (!entries.includes(part)) return 'missing';
    current = path.join(current, part);
  }

  const stat = fs.statSync(current);
  return stat.isDirectory() ? 'dir' : 'file';
}

function isExternalUrl(url: string): boolean {
  return (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('//') ||
    url.startsWith('data:') ||
    url.startsWith('blob:') ||
    url.startsWith('#')
  );
}

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function stripQueryHash(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? url;
}

const projectRoot = process.cwd();
const srcDir = path.join(projectRoot, 'src');
const publicDir = path.join(projectRoot, 'public');
const publicAssetsDir = path.join(publicDir, 'assets');
const distDir = path.join(projectRoot, 'dist');

const errors: string[] = [];
const { base, checkDist } = parseArgs(process.argv.slice(2));

// 1. Validate source /assets/... literal references against public/ (exact case)
const srcFiles = walkFiles(srcDir).filter((f) => /\.(ts|tsx|js|jsx|css)$/.test(f));
const assetLiteralRegex = /['"`](\/assets\/[^'"`\s)]+)['"`]/g;
let checkedSrcRefs = 0;

for (const file of srcFiles) {
  const relFile = path.relative(projectRoot, file);
  const content = fs.readFileSync(file, 'utf8');
  let match: RegExpExecArray | null;
  while ((match = assetLiteralRegex.exec(content)) !== null) {
    const rawRef = match[1];
    if (rawRef.includes('${')) continue;
    const decoded = safeDecode(stripQueryHash(rawRef)).replace(/^\/+/, '');
    checkedSrcRefs += 1;
    const kind = existsExactCase(publicDir, decoded);
    if (kind === 'missing') {
      errors.push(`[SRC] Missing or wrong-case asset referenced in ${relFile}: ${rawRef}`);
    } else if (kind === 'dir' && path.posix.extname(decoded) !== '') {
      errors.push(`[SRC] Expected file but found directory for ${relFile}: ${rawRef}`);
    }
  }
}

// 2. Validate GLB headers and GLTF external buffer/image references under public/assets/
const assetFiles = walkFiles(publicAssetsDir);
let glbCount = 0;
let gltfCount = 0;

for (const file of assetFiles) {
  const relFile = path.relative(projectRoot, file);
  if (file.endsWith('.glb')) {
    glbCount += 1;
    const fd = fs.openSync(file, 'r');
    const header = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, header, 0, 12, 0);
    fs.closeSync(fd);
    if (bytesRead < 12 || header.readUInt32LE(0) !== 0x46546c67) {
      errors.push(`[GLB] Invalid binary GLB header: ${relFile}`);
    }
    const declaredLength = header.readUInt32LE(8);
    const actualSize = fs.statSync(file).size;
    if (declaredLength !== actualSize) {
      errors.push(
        `[GLB] Size mismatch in ${relFile}: header=${declaredLength}B actual=${actualSize}B`
      );
    }
  } else if (file.endsWith('.gltf')) {
    gltfCount += 1;
    let json: {
      buffers?: Array<{ uri?: string }>;
      images?: Array<{ uri?: string }>;
    };
    try {
      json = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      errors.push(`[GLTF] Invalid JSON in ${relFile}: ${(err as Error).message}`);
      continue;
    }

    const baseDir = path.dirname(file);
    const refs = [
      ...(json.buffers ?? []).map((b) => b.uri),
      ...(json.images ?? []).map((img) => img.uri),
    ];

    for (const uri of refs) {
      if (!uri || uri.startsWith('data:')) continue;
      const decodedUri = safeDecode(stripQueryHash(uri));
      if (existsExactCase(baseDir, decodedUri) !== 'file') {
        errors.push(`[GLTF] Missing or wrong-case external URI in ${relFile}: ${uri}`);
      }
    }
  }
}

// 3. Optionally verify built dist/ output for expected Vite base path
let checkedDistHtmlRefs = 0;
let checkedDistCssRefs = 0;

if (checkDist) {
  const indexHtmlPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    errors.push(`[DIST] Missing dist/index.html — run Vite build before --check-dist.`);
  } else {
    const html = fs.readFileSync(indexHtmlPath, 'utf8');
    const attrRegex = /\b(?:src|href)=["']([^"']+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = attrRegex.exec(html)) !== null) {
      const url = match[1];
      if (isExternalUrl(url)) continue;
      checkedDistHtmlRefs += 1;
      if (!url.startsWith(base)) {
        errors.push(`[DIST HTML] URL does not start with base "${base}": ${url}`);
        continue;
      }
      const rel = safeDecode(stripQueryHash(url.slice(base.length)));
      if (existsExactCase(distDir, rel) !== 'file') {
        errors.push(`[DIST HTML] Missing or wrong-case file in dist/ for ${url}`);
      }
    }
  }

  const distAssetsDir = path.join(distDir, 'assets');
  const cssFiles = walkFiles(distAssetsDir).filter((f) => f.endsWith('.css'));
  if (cssFiles.length === 0) {
    errors.push('[DIST CSS] No built CSS files found in dist/assets/.');
  }

  const cssUrlRegex = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
  for (const cssFile of cssFiles) {
    const relCss = path.relative(projectRoot, cssFile);
    const css = fs.readFileSync(cssFile, 'utf8');
    let match: RegExpExecArray | null;
    while ((match = cssUrlRegex.exec(css)) !== null) {
      const url = match[2].trim();
      if (isExternalUrl(url)) continue;
      checkedDistCssRefs += 1;
      if (!url.startsWith(base)) {
        errors.push(
          `[DIST CSS] Asset URL in ${relCss} does not start with base "${base}": ${url}`
        );
        continue;
      }
      const rel = safeDecode(stripQueryHash(url.slice(base.length)));
      if (existsExactCase(distDir, rel) !== 'file') {
        errors.push(
          `[DIST CSS] Missing or wrong-case file in dist/ for ${url} (referenced by ${relCss})`
        );
      }
    }
  }

  if (base !== '/') {
    const jsFiles = walkFiles(distAssetsDir).filter((f) => f.endsWith('.js'));
    const hasBaseInJs = jsFiles.some((f) => fs.readFileSync(f, 'utf8').includes(base));
    if (!hasBaseInJs) {
      errors.push(`[DIST JS] Expected Vite base "${base}" was not found in any dist/assets/*.js bundle.`);
    }
  }
}

console.log(
  `Asset check summary: srcRefs=${checkedSrcRefs}, glb=${glbCount}, gltf=${gltfCount}` +
    (checkDist
      ? `, distBase="${base}", distHtmlRefs=${checkedDistHtmlRefs}, distCssRefs=${checkedDistCssRefs}`
      : '')
);

if (errors.length > 0) {
  console.error(`\nAsset integrity check failed with ${errors.length} error(s):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log('Asset integrity check passed.');
