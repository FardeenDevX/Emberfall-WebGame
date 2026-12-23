import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const projectRoot = process.cwd();
const testsDir = path.join(projectRoot, 'tests');
const tsxCli = path.join(projectRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');

if (!fs.existsSync(testsDir)) {
  console.error(`Tests directory not found: ${testsDir}`);
  process.exit(1);
}

if (!fs.existsSync(tsxCli)) {
  console.error(`tsx CLI not found at ${tsxCli}. Run "bun install --frozen-lockfile" first.`);
  process.exit(1);
}

const testFiles = fs
  .readdirSync(testsDir)
  .filter((name) => name.endsWith('.test.ts'))
  .sort()
  .map((name) => path.join(testsDir, name));

if (testFiles.length === 0) {
  console.error('No *.test.ts files found in tests/.');
  process.exit(1);
}

const nodeTestFiles: string[] = [];
const standaloneFiles: string[] = [];

for (const file of testFiles) {
  const source = fs.readFileSync(file, 'utf8');
  if (/from\s+['"]node:test['"]/.test(source)) {
    nodeTestFiles.push(file);
  } else {
    standaloneFiles.push(file);
  }
}

console.log(
  `Discovered ${testFiles.length} test files (${nodeTestFiles.length} node:test, ${standaloneFiles.length} standalone).`
);

const run = (label: string, args: string[]): void => {
  console.log(`\n==> ${label}`);
  const result = spawnSync(process.execPath, [tsxCli, ...args], {
    cwd: projectRoot,
    stdio: 'inherit',
  });
  if (result.error) {
    console.error(`Failed to run ${label}:`, result.error);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
};

for (const file of standaloneFiles) {
  run(`Standalone: ${path.relative(projectRoot, file)}`, [file]);
}

if (nodeTestFiles.length > 0) {
  run(
    `node:test suites (${nodeTestFiles.length} files)`,
    ['--test', ...nodeTestFiles]
  );
}

console.log(`\nAll ${testFiles.length} test files passed.`);
