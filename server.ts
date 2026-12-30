import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getMySqlStatus,
  loadPayloadFromMySQL,
  syncPayloadToMySQL,
  testAndSaveMySqlConfig,
  saveLocalDiskBackup,
  generateSqlDump,
  loadLocalDiskState,
  LOCAL_DATA_DIR,
  LOCAL_BACKUP_DIR,
} from './server/mysqlDb.ts';
import type { MySqlConfig, SyncPayload } from './server/mysqlDb.ts';
import { getReadySqliteDb, copySqliteDatabaseFile, SQLITE_DB_PATH } from './server/sqliteDb.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface StartServerOptions {
  port?: number;
  host?: string;
  appRoot?: string;
}

export async function startServer(options: StartServerOptions = {}) {
  const app = express();
  const httpServer = http.createServer(app);
  const appRoot = options.appRoot ? path.resolve(options.appRoot) : __dirname;
  const port = options.port !== undefined ? options.port : Number(process.env.PORT || 3000);
  const host = options.host || '0.0.0.0';
  const isProd = process.env.NODE_ENV === 'production';

  // Initialize embedded SQLite ("MySQL Lite") database on startup
  await getReadySqliteDb();

  // Support large JSON payloads (base64 jewelry photos, letterhead & certificate JPGs)
  app.use(express.json({ limit: '50mb' }));

  // Serve AI Studio uploaded media assets reliably
  app.use('/assets/aistudio', (req, res, next) => {
    try {
      const rawPath = (req.url || '/').split('?')[0].split('#')[0];
      const decodedPath = decodeURIComponent(rawPath).replace(/^\/+/, '');
      const aistudioDir = path.resolve(appRoot, 'public', 'assets', 'aistudio');
      const filePath = path.resolve(aistudioDir, decodedPath);

      if (
        (filePath === aistudioDir || filePath.startsWith(aistudioDir + path.sep)) &&
        fs.existsSync(filePath) &&
        fs.statSync(filePath).isFile()
      ) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(filePath);
        return;
      }
    } catch {
      // fall through
    }
    next();
  });

  // Health Check
  app.get('/api/health', async (_req, res) => {
    const status = await getMySqlStatus();
    res.json({
      ok: true,
      platform: process.platform,
      offlineReady: true,
      ...status,
    });
  });

  // Full Offline / Multi-Device Sync: Pull latest from MySQL (or local disk fallback)
  app.get('/api/sync', async (_req, res) => {
    try {
      const payload = await loadPayloadFromMySQL();
      if (!payload) {
        res.json({
          version: 0,
          updatedAt: new Date().toISOString(),
          data: null,
        });
        return;
      }
      res.json(payload);
    } catch (err) {
      console.error('Error in GET /api/sync:', err);
      res.status(500).json({ error: 'Failed to load database state' });
    }
  });

  // Full Offline / Multi-Device Sync: Push to Local MySQL + Local Disk
  app.post('/api/sync', async (req, res) => {
    try {
      const payload = req.body as SyncPayload;
      if (!payload || typeof payload !== 'object') {
        res.status(400).json({ error: 'Invalid sync payload' });
        return;
      }
      const savedToMySql = await syncPayloadToMySQL(payload);
      res.json({
        success: true,
        savedToMySql,
        savedToLocalDisk: true,
        timestamp: Date.now(),
      });
    } catch (err) {
      console.error('Error in POST /api/sync:', err);
      res.status(500).json({ error: 'Failed to persist data' });
    }
  });

  // MySQL Connection Status & Table Row Counts
  app.get('/api/mysql/status', async (_req, res) => {
    try {
      const status = await getMySqlStatus();
      res.json(status);
    } catch (err) {
      res.status(500).json({
        connected: false,
        storageEngine: 'local-disk',
        localDataDir: LOCAL_DATA_DIR,
        localBackupDir: LOCAL_BACKUP_DIR,
        error: err instanceof Error ? err.message : 'Status check failed',
        tableCounts: {},
      });
    }
  });

  // Test & Save MySQL Connection Settings (Windows 10/11 Local MySQL)
  app.post('/api/mysql/test', async (req, res) => {
    try {
      const body = req.body || {};
      const cfg: MySqlConfig = {
        host: String(body.host || '127.0.0.1').trim(),
        port: Number(body.port || 3306),
        user: String(body.user || 'root').trim(),
        password: String(body.password ?? ''),
        database: String(body.database || 'wcs_inventory').trim(),
      };
      const payloadToMigrate = body.currentPayload || loadLocalDiskState();
      const status = await testAndSaveMySqlConfig(cfg, payloadToMigrate);
      res.json(status);
    } catch (err) {
      res.status(400).json({
        connected: false,
        storageEngine: 'local-disk',
        error: err instanceof Error ? err.message : 'MySQL connection failed',
      });
    }
  });

  // Save Timestamped Local Backup (.json + .sql) directly onto PC Hard Drive
  app.post('/api/mysql/backup-local', async (req, res) => {
    try {
      const payload = req.body?.payload as SyncPayload | undefined;
      if (payload && payload.data) {
        await syncPayloadToMySQL(payload);
      }
      const result = await saveLocalDiskBackup(payload || null);
      res.json({
        success: true,
        ...result,
      });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: err instanceof Error ? err.message : 'Local backup failed',
      });
    }
  });

  // Download Complete MySQL (.sql) Database Dump
  app.get('/api/mysql/download-sql', async (_req, res) => {
    try {
      const payload = (await loadPayloadFromMySQL()) || loadLocalDiskState();
      const sql = generateSqlDump(payload);
      const stamp = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/sql; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="wcs_inventory_mysql_${stamp}.sql"`
      );
      res.send(sql);
    } catch (err) {
      res.status(500).json({ error: 'Failed to generate SQL dump' });
    }
  });

  // Download Live Embedded SQLite (MySQL Lite) .db File
  app.get('/api/sqlite/download-db', async (_req, res) => {
    try {
      await getReadySqliteDb();
      const tempCopy = path.join(LOCAL_DATA_DIR, 'wcs_inventory_export.db');
      const ok = await copySqliteDatabaseFile(tempCopy);
      const sourcePath = ok && fs.existsSync(tempCopy) ? tempCopy : SQLITE_DB_PATH;
      if (!fs.existsSync(sourcePath)) {
        res.status(404).json({ error: 'SQLite database file not initialized yet' });
        return;
      }
      res.download(sourcePath, 'wcs_inventory.db');
    } catch {
      res.status(500).json({ error: 'Failed to export SQLite database' });
    }
  });

  const resolveWindowsInstallerPath = () => {
    const candidates = [
      path.resolve(appRoot, 'dist-electron', 'setup.exe'),
      path.resolve(appRoot, 'dist-electron', 'WCS-Gems-POS-Setup.exe'),
      path.resolve(appRoot, 'public', 'downloads', 'WCS-Gems-POS-Setup.exe'),
    ];
    return candidates.find((p) => fs.existsSync(p)) || candidates[0];
  };

  // Windows Setup.exe Installer Info & Download
  app.get('/api/windows-installer/info', (_req, res) => {
    const exePath = resolveWindowsInstallerPath();
    if (fs.existsSync(exePath)) {
      const stat = fs.statSync(exePath);
      res.json({
        available: true,
        filename: 'setup.exe',
        sizeBytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
      });
    } else {
      res.json({
        available: false,
        filename: 'setup.exe',
        sizeBytes: 0,
      });
    }
  });

  app.get('/api/windows-installer/download', (req, res) => {
    const exePath = resolveWindowsInstallerPath();
    if (!fs.existsSync(exePath)) {
      res.status(404).json({ error: 'Windows installer not built yet' });
      return;
    }
    const requestedName =
      req.query.filename === 'WCS-Gems-POS-Setup.exe' ? 'WCS-Gems-POS-Setup.exe' : 'setup.exe';
    res.download(exePath, requestedName);
  });

  app.get('/downloads/setup.exe', (_req, res) => {
    const exePath = resolveWindowsInstallerPath();
    if (!fs.existsSync(exePath)) {
      res.status(404).json({ error: 'Windows installer not built yet' });
      return;
    }
    res.download(exePath, 'setup.exe');
  });

  // Vite Middleware (Dev) or Static Dist Serving (Offline Production)
  const distCandidates = [
    path.resolve(appRoot, 'app-dist'),
    path.resolve(appRoot, 'dist'),
  ];
  const distDir = distCandidates.find((p) => fs.existsSync(p)) || distCandidates[1];
  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    if (disableHmr) {
      // When HMR is disabled (e.g. behind a reverse proxy where port 24678 is unreachable),
      // serve a clean /@vite/client shim so the browser never opens a failing WebSocket.
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(
          [
            'const sheetsMap = new Map();',
            "if (typeof document !== 'undefined') {",
            "  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {",
            "    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);",
            '  });',
            '}',
            'export class ErrorOverlay {}',
            'export function createHotContext() {',
            '  return {',
            '    data: {},',
            '    accept() {},',
            '    acceptExports() {},',
            '    dispose() {},',
            '    prune() {},',
            '    decline() {},',
            '    invalidate() {},',
            '    on() {},',
            '    off() {},',
            '    send() {},',
            '  };',
            '}',
            'export function injectQuery(url) {',
            '  return url;',
            '}',
            'export function updateStyle(id, content) {',
            '  let style = sheetsMap.get(id);',
            '  if (!style) {',
            "    style = document.createElement('style');",
            "    style.setAttribute('type', 'text/css');",
            "    style.setAttribute('data-vite-dev-id', id);",
            '    style.textContent = content;',
            '    document.head.appendChild(style);',
            '  } else {',
            '    style.textContent = content;',
            '  }',
            '  sheetsMap.set(id, style);',
            '}',
            'export function removeStyle(id) {',
            '  const style = sheetsMap.get(id);',
            '  if (style) {',
            '    style.remove();',
            '    sheetsMap.delete(id);',
            '  }',
            '}',
          ].join('\n')
        );
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const actualPort: number = await new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      reject(err);
    };
    httpServer.once('error', onError);
    httpServer.listen(port, host, () => {
      httpServer.off('error', onError);
      const addr = httpServer.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      console.log(
        `[WCS Offline Server] Running at http://localhost:${boundPort} (${isProd ? 'production' : 'development'})`
      );
      resolve(boundPort);
    });
  });

  return {
    port: actualPort,
    close: () =>
      new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      }),
  };
}

if (process.env.WCS_EMBEDDED !== 'true') {
  startServer().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}
