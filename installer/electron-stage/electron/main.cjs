const { app, BrowserWindow, shell, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

let mainWindow = null;
let serverHandle = null;

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function resolveAppRoot() {
  return app.getAppPath();
}

function loadEnvFromInstallDir(appRoot, userDataDir) {
  const candidates = [
    path.join(userDataDir, '.env'),
    path.join(appRoot, '.env'),
    path.join(path.dirname(app.getPath('exe')), '.env'),
  ];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      try {
        const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
        for (const raw of lines) {
          const line = raw.trim();
          if (!line || line.startsWith('#')) continue;
          const eq = line.indexOf('=');
          if (eq <= 0) continue;
          const key = line.slice(0, eq).trim();
          const val = line.slice(eq + 1).trim();
          if (key && process.env[key] === undefined) {
            process.env[key] = val;
          }
        }
      } catch {
        // ignore malformed .env
      }
      break;
    }
  }
}

async function startEmbeddedBackend() {
  if (process.env.ELECTRON_START_URL) {
    return { url: process.env.ELECTRON_START_URL, handle: null };
  }

  const appRoot = resolveAppRoot();
  const userDataDir = app.getPath('userData');
  fs.mkdirSync(userDataDir, { recursive: true });

  loadEnvFromInstallDir(appRoot, userDataDir);

  process.env.WCS_EMBEDDED = 'true';
  process.env.WCS_DATA_DIR = userDataDir;
  process.env.NODE_ENV = 'production';

  const compiledServer = path.join(appRoot, 'server.mjs');
  const devServer = path.join(appRoot, 'server.ts');
  const serverEntry = fs.existsSync(compiledServer) ? compiledServer : devServer;

  const mod = await import(pathToFileURL(serverEntry).href);
  const handle = await mod.startServer({
    port: 0,
    host: '127.0.0.1',
    appRoot,
  });

  return {
    url: `http://127.0.0.1:${handle.port}`,
    handle,
  };
}

function createWindow(startUrl) {
  const appRoot = resolveAppRoot();
  const iconCandidates = [
    path.join(appRoot, 'electron', 'icon.png'),
    path.join(appRoot, 'dist', 'pwa-512x512.png'),
    path.join(appRoot, 'public', 'pwa-512x512.png'),
  ];
  const iconPath = iconCandidates.find((p) => fs.existsSync(p));

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    title: 'WCS Jewelry & Gemstone POS',
    backgroundColor: '#090d15',
    autoHideMenuBar: true,
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (
      url.startsWith('https://') ||
      url.startsWith('http://wa.me') ||
      url.startsWith('whatsapp://') ||
      url.startsWith('mailto:')
    ) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    if (url.startsWith('http://127.0.0.1:') || url.startsWith('http://localhost:')) {
      return { action: 'allow' };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.loadURL(startUrl);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  try {
    const { url, handle } = await startEmbeddedBackend();
    serverHandle = handle;
    createWindow(url);
  } catch (err) {
    dialog.showErrorBox(
      'WCS Gems POS Startup Error',
      err instanceof Error ? err.stack || err.message : String(err)
    );
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && serverHandle) {
      createWindow(`http://127.0.0.1:${serverHandle.port}`);
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', async () => {
  if (serverHandle && typeof serverHandle.close === 'function') {
    try {
      await serverHandle.close();
    } catch {
      // ignore close errors
    }
  }
});
