import fs from 'node:fs';
import path from 'node:path';
import cp from 'node:child_process';

const projectRoot = process.cwd();
const srcGltfDir = path.join(projectRoot, 'dev-assets/medieval-village-megakit-standard/glTF');
const merchantHtmlPath = path.join(
  projectRoot,
  'dev-assets/medieval-village-megakit-standard/_audit/merchant-prototype/index.html'
);
const outBaseDir = path.join(projectRoot, 'public/assets/environment/medieval-village/megakit');
const outGltfDir = path.join(outBaseDir, 'glTF');
const outTexDir = outGltfDir;

fs.mkdirSync(outGltfDir, { recursive: true });

const html = fs.readFileSync(merchantHtmlPath, 'utf8');
const matchFiles = html.match(/const FILES\s*=\s*\{([\s\S]*?)\};/);
if (!matchFiles) {
  throw new Error('Could not parse FILES map from merchant-prototype/index.html');
}
const filesMap = new Function(`return ({${matchFiles[1]}});`)();
const gltfFiles = [...new Set(Object.values(filesMap))].sort();

const binFiles = new Set();
const texFiles = new Set();
let origGltfBytes = 0;
let origBinBytes = 0;
let outGltfBytes = 0;
let outBinBytes = 0;

for (const filename of gltfFiles) {
  const srcPath = path.join(srcGltfDir, filename);
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Missing source GLTF: ${srcPath}`);
  }
  const raw = fs.readFileSync(srcPath, 'utf8');
  origGltfBytes += Buffer.byteLength(raw, 'utf8');
  const json = JSON.parse(raw);

  for (const buf of json.buffers || []) {
    if (buf.uri && !buf.uri.startsWith('data:')) {
      binFiles.add(buf.uri);
    }
  }
  for (const img of json.images || []) {
    if (img.uri && !img.uri.startsWith('data:')) {
      const baseName = path.posix.basename(img.uri);
      texFiles.add(baseName);
      img.uri = baseName;
    }
  }

  const outJson = JSON.stringify(json);
  outGltfBytes += Buffer.byteLength(outJson, 'utf8');
  fs.writeFileSync(path.join(outGltfDir, filename), outJson, 'utf8');
}

for (const binName of [...binFiles].sort()) {
  const srcBin = path.join(srcGltfDir, binName);
  if (!fs.existsSync(srcBin)) {
    throw new Error(`Missing source BIN: ${srcBin}`);
  }
  const dstBin = path.join(outGltfDir, binName);
  fs.copyFileSync(srcBin, dstBin);
  const sz = fs.statSync(srcBin).size;
  origBinBytes += sz;
  outBinBytes += sz;
}

const texStats = [];
let origTexBytes = 0;
let outTexBytes = 0;

for (const texName of [...texFiles].sort()) {
  const srcTex = path.join(srcGltfDir, texName);
  if (!fs.existsSync(srcTex)) {
    throw new Error(`Missing source texture: ${srcTex}`);
  }
  const dstTex = path.join(outTexDir, texName);
  const origSize = fs.statSync(srcTex).size;
  origTexBytes += origSize;

  const identifyRaw = cp
    .execFileSync('identify', ['-format', '%w %h %r', srcTex])
    .toString()
    .trim();
  const [wStr, hStr, ...classParts] = identifyRaw.split(' ');
  const w = Number(wStr);
  const h = Number(hStr);
  const hasAlpha = classParts.join(' ').includes('Matte');
  const isDataMap = /_(Normal|ORM|Roughness|Metalness)\./i.test(texName);

  if (w > 1024 || h > 1024) {
    // Resize 2048x2048 -> 1024x1024. Preserve linear data channels for Normal/ORM/Roughness maps.
    const args = isDataMap
      ? [
          srcTex,
          '-filter',
          'Triangle',
          '-resize',
          '1024x1024!',
          '-strip',
          hasAlpha ? `PNG32:${dstTex}` : `PNG24:${dstTex}`,
        ]
      : [
          srcTex,
          '-filter',
          'Lanczos',
          '-resize',
          '1024x1024!',
          '-strip',
          hasAlpha ? `PNG32:${dstTex}` : `PNG24:${dstTex}`,
        ];
    cp.execFileSync('convert', args);
  } else {
    fs.copyFileSync(srcTex, dstTex);
  }

  const outSize = fs.statSync(dstTex).size;
  outTexBytes += outSize;
  const outDims = cp
    .execFileSync('identify', ['-format', '%wx%h', dstTex])
    .toString()
    .trim();

  texStats.push({
    file: texName,
    from: `${w}x${h}`,
    to: outDims,
    origKB: Math.round(origSize / 1024),
    outKB: Math.round(outSize / 1024),
    isDataMap,
    hasAlpha,
  });
}

console.log(
  JSON.stringify(
    {
      gltfCount: gltfFiles.length,
      binCount: binFiles.size,
      texCount: texFiles.size,
      origGltfKB: Math.round(origGltfBytes / 1024),
      outGltfKB: Math.round(outGltfBytes / 1024),
      origBinKB: Math.round(origBinBytes / 1024),
      origTexMB: Number((origTexBytes / 1024 / 1024).toFixed(2)),
      outTexMB: Number((outTexBytes / 1024 / 1024).toFixed(2)),
      diskSavingsPct: Number(((1 - outTexBytes / origTexBytes) * 100).toFixed(1)),
      texStats,
    },
    null,
    2
  )
);
