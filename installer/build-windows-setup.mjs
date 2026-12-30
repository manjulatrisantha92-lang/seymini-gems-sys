import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { build as esbuild } from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const STAGE = path.join(__dirname, 'stage');
const DOWNLOADS_DIR = path.join(ROOT, 'public', 'downloads');

function copyRecursive(src, dest, excludeNames = new Set()) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    const base = path.basename(src);
    if (excludeNames.has(base)) return;
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry), excludeNames);
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function collectProductionDeps(pkgName, visited = new Set()) {
  if (visited.has(pkgName)) return visited;
  const pkgPath = path.join(ROOT, 'node_modules', pkgName, 'package.json');
  if (!fs.existsSync(pkgPath)) return visited;
  visited.add(pkgName);
  try {
    const pkgJson = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const deps = Object.keys(pkgJson.dependencies || {});
    for (const dep of deps) {
      collectProductionDeps(dep, visited);
    }
  } catch {
    // ignore malformed package.json
  }
  return visited;
}

console.log('[1/4] Building production Vite frontend bundle...');
execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });

console.log('[2/4] Preparing clean offline installer stage...');
fs.rmSync(STAGE, { recursive: true, force: true });
fs.mkdirSync(STAGE, { recursive: true });
fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });

// Copy compiled frontend (excluding downloads folder to avoid recursion)
copyRecursive(path.join(ROOT, 'dist'), path.join(STAGE, 'dist'), new Set(['downloads']));

// Compile server.ts -> server.mjs so it runs on any Node.js 18/20/22/24+ without tsx
await esbuild({
  entryPoints: [path.join(ROOT, 'server.ts')],
  outfile: path.join(STAGE, 'server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  target: 'node18',
  logLevel: 'silent',
});

// Copy backend server, MySQL schema, config, and Windows batch scripts
const filesToCopy = [
  'server.ts',
  'package.json',
  '.env.example',
  'START-OFFLINE-PC.bat',
  'SETUP-WINDOWS-OFFLINE.bat',
  'BACKUP-LOCAL-PC.bat',
  'README-WINDOWS-OFFLINE.md',
];
for (const f of filesToCopy) {
  const src = path.join(ROOT, f);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(STAGE, f));
  }
}

copyRecursive(path.join(ROOT, 'server'), path.join(STAGE, 'server'));
copyRecursive(path.join(ROOT, 'database'), path.join(STAGE, 'database'));

// Bundle pure-JS production runtime dependencies (express, mysql2, dotenv) so PC needs zero internet
console.log('[3/4] Staging cross-platform production node_modules (express, mysql2, dotenv)...');
const prodPackages = new Set();
for (const rootPkg of ['express', 'mysql2', 'dotenv']) {
  collectProductionDeps(rootPkg, prodPackages);
}
for (const pkg of prodPackages) {
  const srcPkgDir = path.join(ROOT, 'node_modules', pkg);
  const destPkgDir = path.join(STAGE, 'node_modules', pkg);
  if (fs.existsSync(srcPkgDir)) {
    copyRecursive(srcPkgDir, destPkgDir, new Set(['.bin', 'test', 'tests', '__tests__']));
  }
}
console.log(`Staged ${prodPackages.size} runtime packages.`);

console.log('[4/4] Compiling Windows Setup.exe with NSIS...');
execSync('makensis wcs-setup.nsi', { cwd: __dirname, stdio: 'inherit' });

// Clean up temporary stage folder
fs.rmSync(STAGE, { recursive: true, force: true });

const exePath = path.join(DOWNLOADS_DIR, 'WCS-Gems-POS-Setup.exe');
if (fs.existsSync(exePath)) {
  const sizeMB = (fs.statSync(exePath).size / (1024 * 1024)).toFixed(2);
  console.log(`\n[SUCCESS] Built Windows installer: ${exePath} (${sizeMB} MB)`);
}
