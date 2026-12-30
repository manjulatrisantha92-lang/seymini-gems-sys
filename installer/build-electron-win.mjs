import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build as esbuild } from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ELECTRON_STAGE = path.join(__dirname, 'electron-stage');
const DIST_ELECTRON = path.join(ROOT, 'dist-electron');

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

console.log('[1/6] Building production Vite frontend bundle (dist/)...');
execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });

console.log('[2/6] Preparing clean Electron application stage...');
fs.rmSync(ELECTRON_STAGE, { recursive: true, force: true });
fs.rmSync(DIST_ELECTRON, { recursive: true, force: true });
fs.mkdirSync(ELECTRON_STAGE, { recursive: true });
fs.mkdirSync(DIST_ELECTRON, { recursive: true });

// Ensure electron/icon.png exists from pwa-512x512.png
const srcIcon = path.join(ROOT, 'public', 'pwa-512x512.png');
const electronIcon = path.join(ROOT, 'electron', 'icon.png');
if (fs.existsSync(srcIcon) && !fs.existsSync(electronIcon)) {
  fs.copyFileSync(srcIcon, electronIcon);
}

// Copy into app-dist/ so electron-builder never skips it due to .gitignore 'dist/'
copyRecursive(path.join(ROOT, 'dist'), path.join(ELECTRON_STAGE, 'app-dist'), new Set(['downloads']));
copyRecursive(path.join(ROOT, 'electron'), path.join(ELECTRON_STAGE, 'electron'));
copyRecursive(path.join(ROOT, 'database'), path.join(ELECTRON_STAGE, 'database'));
if (fs.existsSync(path.join(ROOT, '.env.example'))) {
  fs.copyFileSync(path.join(ROOT, '.env.example'), path.join(ELECTRON_STAGE, '.env.example'));
}

console.log('[3/6] Compiling embedded backend server (server.mjs)...');
await esbuild({
  entryPoints: [path.join(ROOT, 'server.ts')],
  outfile: path.join(ELECTRON_STAGE, 'server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  target: 'node18',
  logLevel: 'silent',
});

// Stage ONLY backend runtime dependencies (express, mysql2, dotenv) so setup.exe stays lean
console.log('[4/6] Staging production backend node_modules (express, mysql2, dotenv)...');
const prodPackages = new Set();
for (const rootPkg of ['express', 'mysql2', 'dotenv']) {
  collectProductionDeps(rootPkg, prodPackages);
}
for (const pkg of prodPackages) {
  const srcPkgDir = path.join(ROOT, 'node_modules', pkg);
  const destPkgDir = path.join(ELECTRON_STAGE, 'node_modules', pkg);
  if (fs.existsSync(srcPkgDir)) {
    copyRecursive(srcPkgDir, destPkgDir, new Set(['.bin', 'test', 'tests', '__tests__']));
  }
}

const rootPkgJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const electronVersion = (rootPkgJson.devDependencies?.electron || '45.3.2').replace(/^[\^~]/, '');

const stagePkg = {
  name: 'wcs-gems-pos',
  productName: 'WCS Gems POS',
  version: rootPkgJson.version || '1.0.0',
  description: 'WCS Jewelry & Gemstone Stock Inventory & POS (Offline Desktop)',
  author: 'WCS Gems & Fine Jewelry',
  main: 'electron/main.cjs',
  type: 'module',
  dependencies: {
    express: rootPkgJson.dependencies.express,
    mysql2: rootPkgJson.dependencies.mysql2,
    dotenv: rootPkgJson.dependencies.dotenv,
  },
  devDependencies: {
    electron: electronVersion,
  },
  build: {
    appId: 'com.wcsgems.pos',
    productName: 'WCS Gems POS',
    asar: false,
    directories: {
      output: DIST_ELECTRON,
    },
    files: [
      'app-dist/**/*',
      'electron/**/*',
      'database/**/*',
      'server.mjs',
      '.env.example',
      'package.json',
      'node_modules/**/*',
    ],
    win: {
      target: [
        {
          target: 'dir',
          arch: ['x64'],
        },
      ],
      icon: 'electron/icon.png',
      signAndEditExecutable: false,
    },
  },
};

fs.writeFileSync(path.join(ELECTRON_STAGE, 'package.json'), JSON.stringify(stagePkg, null, 2));

console.log('[5/6] Packaging Windows Electron runtime (dist-electron/win-unpacked)...');
const electronBuilderBin = path.join(ROOT, 'node_modules', '.bin', 'electron-builder');
execSync(
  `"${electronBuilderBin}" --win dir --x64 --projectDir "${ELECTRON_STAGE}"`,
  {
    cwd: ROOT,
    stdio: 'inherit',
    env: {
      ...process.env,
      CSC_IDENTITY_AUTO_DISCOVERY: 'false',
    },
  }
);

const packedIndex = path.join(DIST_ELECTRON, 'win-unpacked', 'resources', 'app', 'app-dist', 'index.html');
if (!fs.existsSync(packedIndex)) {
  throw new Error(`Expected packed frontend missing at: ${packedIndex}`);
}

function findMakensis() {
  try {
    const sys = execSync('which makensis', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (sys) return { bin: sys, nsisDir: undefined };
  } catch {
    // not on PATH
  }
  const cacheRoot = path.join(process.env.HOME || '/root', '.cache', 'electron-builder');
  if (fs.existsSync(cacheRoot)) {
    for (const entry of fs.readdirSync(cacheRoot)) {
      if (!entry.startsWith('nsis-') || entry.startsWith('nsis-resources')) continue;
      const outer = path.join(cacheRoot, entry);
      if (!fs.statSync(outer).isDirectory()) continue;
      for (const sub of fs.readdirSync(outer)) {
        const subDir = path.join(outer, sub);
        const candidate = path.join(subDir, 'linux', 'makensis');
        if (fs.existsSync(candidate)) {
          return { bin: candidate, nsisDir: subDir };
        }
      }
    }
  }
  throw new Error('Could not find makensis on PATH or in ~/.cache/electron-builder');
}

console.log('[6/6] Compiling Windows setup.exe installer with NSIS...');
const { bin: makensisBin, nsisDir } = findMakensis();
execSync(`"${makensisBin}" wcs-electron-setup.nsi`, {
  cwd: __dirname,
  stdio: 'inherit',
  env: {
    ...process.env,
    ...(nsisDir ? { NSISDIR: nsisDir } : {}),
  },
});

const builtExe = path.join(DIST_ELECTRON, 'WCS-Gems-POS-Setup.exe');
const setupExe = path.join(DIST_ELECTRON, 'setup.exe');
if (!fs.existsSync(builtExe)) {
  throw new Error(`Expected installer missing at: ${builtExe}`);
}
fs.copyFileSync(builtExe, setupExe);

fs.rmSync(ELECTRON_STAGE, { recursive: true, force: true });

const sizeMB = (fs.statSync(setupExe).size / (1024 * 1024)).toFixed(2);
console.log(`\n[SUCCESS] Built standalone Windows Electron installer:`);
console.log(`  - ${setupExe} (${sizeMB} MB)`);
console.log(`  - ${builtExe} (${sizeMB} MB)`);
