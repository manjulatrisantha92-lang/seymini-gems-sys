import React, { useEffect, useState } from 'react';
import {
  Database,
  HardDrive,
  Server,
  CheckCircle2,
  AlertTriangle,
  Download,
  RefreshCw,
  FolderOpen,
  ShieldCheck,
  Monitor,
  Save,
  FileCode,
} from 'lucide-react';
import { buildFullSyncPayload, MultiDeviceSyncService } from '../../services/syncService';
import { useToast } from '../common/Toast';

interface MySqlStatusResponse {
  connected: boolean;
  storageEngine: 'mysql' | 'sqlite' | 'local-disk';
  host: string;
  port: number;
  database: string;
  user: string;
  serverVersion?: string;
  mysqlDataDir?: string;
  sqliteReady?: boolean;
  sqliteDbPath?: string;
  sqliteSizeBytes?: number;
  localDataDir: string;
  localBackupDir: string;
  error?: string;
  tableCounts: Record<string, number>;
}

export const LocalMySqlView: React.FC = () => {
  const { showToast } = useToast();
  const [status, setStatus] = useState<MySqlStatusResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [isBackingUp, setIsBackingUp] = useState<boolean>(false);
  const [lastBackupPaths, setLastBackupPaths] = useState<{
    jsonPath: string;
    sqlPath: string;
    dbPath?: string;
    timestamp: string;
  } | null>(null);
  const [installerInfo, setInstallerInfo] = useState<{
    available: boolean;
    filename: string;
    sizeBytes: number;
  } | null>(null);

  // Form state for Windows 10/11 MySQL connection
  const [host, setHost] = useState('127.0.0.1');
  const [port, setPort] = useState('3306');
  const [user, setUser] = useState('root');
  const [password, setPassword] = useState('');
  const [database, setDatabase] = useState('wcs_inventory');

  const fetchStatus = async () => {
    try {
      setIsLoading(true);
      const res = await fetch('/api/mysql/status', { cache: 'no-store' });
      if (res.ok) {
        const data: MySqlStatusResponse = await res.json();
        setStatus(data);
        if (data.host) setHost(data.host);
        if (data.port) setPort(String(data.port));
        if (data.user) setUser(data.user);
        if (data.database) setDatabase(data.database);
      }
    } catch (err) {
      console.error('Failed to check MySQL status:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
    fetch('/api/windows-installer/info', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((info) => {
        if (info) setInstallerInfo(info);
      })
      .catch(() => {});
  }, []);

  const handleTestAndSaveMySql = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsTesting(true);
      const currentPayload = buildFullSyncPayload();
      const res = await fetch('/api/mysql/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host,
          port: Number(port || 3306),
          user,
          password,
          database,
          currentPayload,
        }),
      });
      const data = await res.json();
      if (res.ok && data.connected) {
        setStatus(data);
        await MultiDeviceSyncService.pushLocalToServer();
        showToast(
          `Connected to local MySQL (${data.database}) & initialized all 22 tables!`,
          'success'
        );
      } else {
        showToast(
          data.error || 'Could not connect to MySQL. Ensure MySQL service is running on this PC.',
          'error'
        );
      }
    } catch {
      showToast('Failed to reach local server API.', 'error');
    } finally {
      setIsTesting(false);
    }
  };

  const handleSaveLocalBackup = async () => {
    try {
      setIsBackingUp(true);
      const payload = buildFullSyncPayload();
      const res = await fetch('/api/mysql/backup-local', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payload }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setLastBackupPaths({
          jsonPath: data.jsonPath,
          sqlPath: data.sqlPath,
          dbPath: data.dbPath,
          timestamp: data.timestamp,
        });
        showToast('Saved local SQLite (.db), MySQL (.sql) & JSON backup onto PC hard drive!', 'success');
      } else {
        showToast(data.error || 'Backup failed.', 'error');
      }
    } catch {
      showToast('Backup request failed.', 'error');
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleDownloadSqlDump = () => {
    window.location.href = '/api/mysql/download-sql';
  };

  const handleDownloadSqliteDb = () => {
    window.location.href = '/api/sqlite/download-db';
  };

  const tableLabels: { key: string; label: string }[] = [
    { key: 'products', label: 'Products & Gems' },
    { key: 'invoices', label: 'Sales Invoices' },
    { key: 'certificates', label: 'Gem Certificates' },
    { key: 'customers', label: 'Customers' },
    { key: 'workshops', label: 'Workshops' },
    { key: 'workshop_orders', label: 'Workshop Orders' },
    { key: 'purchase_orders', label: 'Purchase Orders' },
    { key: 'users', label: 'Staff Users' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900/80 p-5 rounded-xl border border-slate-800 shadow-md">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400">
            <Database className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight flex flex-wrap items-center gap-2">
              Offline PC &amp; Local MySQL Database
              <span className="text-xs px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/30 font-mono">
                Windows 10 &amp; 11 Ready
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              100% offline local operation — all inventory, invoices, certificates, and photos save locally on this computer
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={fetchStatus}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Status</span>
          </button>

          <button
            type="button"
            onClick={handleSaveLocalBackup}
            disabled={isBackingUp}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors shadow cursor-pointer"
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>{isBackingUp ? 'Saving...' : 'Save Backup to PC Disk'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadSqliteDb}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-colors shadow cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Download SQLite .DB</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadSqlDump}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-slate-950 text-xs font-bold transition-colors shadow cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download .SQL Dump</span>
          </button>
        </div>
      </div>

      {/* Windows 10 & 11 Setup.exe Installer Download Card */}
      {installerInfo?.available && (
        <div className="p-5 rounded-xl bg-gradient-to-r from-amber-500/15 via-slate-900 to-emerald-500/10 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 shrink-0">
              <Monitor className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-amber-300">
                Windows 10 &amp; Windows 11 Standalone Desktop Installer ({installerInfo.filename})
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Self-contained Electron Desktop App + embedded offline server, local MySQL database schema, Desktop &amp; Start Menu shortcuts + Uninstaller — works on any PC without Node.js (
                <span className="font-mono text-amber-200">
                  {(installerInfo.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                </span>
                ).
              </p>
            </div>
          </div>

          <a
            href="/api/windows-installer/download?filename=setup.exe"
            download="setup.exe"
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-lg transition-all shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download setup.exe</span>
          </a>
        </div>
      )}

      {/* Active Storage Engine Banner */}
      {status && (
        <div
          className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            status.connected || status.sqliteReady
              ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
              : 'bg-amber-950/30 border-amber-500/40 text-amber-200'
          }`}
        >
          <div className="flex items-start gap-3">
            {status.connected || status.sqliteReady ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="text-xs space-y-1">
              <div className="font-bold text-sm">
                {status.connected
                  ? `Connected to Local MySQL (${status.serverVersion || 'MySQL'}) + Embedded SQLite — Database: ${status.database}`
                  : status.sqliteReady
                  ? `Embedded SQLite ("MySQL Lite") Database Active — 22 SQL Tables Ready (${((status.sqliteSizeBytes || 0) / 1024).toFixed(1)} KB)`
                  : 'Running in Local PC Disk Mode'}
              </div>
              <div className="text-[11px] opacity-90 font-mono space-y-0.5">
                {status.sqliteDbPath && <div>SQLite (.db) File: {status.sqliteDbPath}</div>}
                {status.mysqlDataDir && <div>MySQL Disk Folder: {status.mysqlDataDir}</div>}
                <div>Local Data Folder: {status.localDataDir}</div>
                <div>Local Backups Folder: {status.localBackupDir}</div>
              </div>
              {!status.connected && status.error && (
                <div className="text-[11px] text-amber-300/90 pt-1">
                  All records are automatically saved in your local SQLite relational database (<span className="font-mono">wcs_inventory.db</span>) with zero setup. To also sync with MySQL Server 8.x / XAMPP on this PC, enter credentials below.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {lastBackupPaths && (
        <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-500/40 text-xs text-emerald-200 space-y-1">
          <div className="font-bold flex items-center gap-1.5 text-emerald-300">
            <FolderOpen className="w-4 h-4" />
            Local PC Backup Saved Successfully ({lastBackupPaths.timestamp})
          </div>
          {lastBackupPaths.dbPath && (
            <div className="font-mono text-[11px]">• SQLite Database (.db): {lastBackupPaths.dbPath}</div>
          )}
          <div className="font-mono text-[11px]">• MySQL Dump (.sql): {lastBackupPaths.sqlPath}</div>
          <div className="font-mono text-[11px]">• JSON Snapshot: {lastBackupPaths.jsonPath}</div>
        </div>
      )}

      {/* Table Row Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        {tableLabels.map((item) => (
          <div
            key={item.key}
            className="bg-slate-900/80 border border-slate-800 p-3 rounded-xl text-center"
          >
            <span className="text-[10px] text-slate-400 uppercase font-mono block truncate">
              {item.label}
            </span>
            <span className="text-lg font-bold text-amber-300 font-mono mt-1 block">
              {status?.tableCounts?.[item.key] ?? 0}
            </span>
          </div>
        ))}
      </div>

      {/* Main 2-Column Configuration & Windows Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Local MySQL Connection Settings */}
        <form
          onSubmit={handleTestAndSaveMySql}
          className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-4 shadow-md"
        >
          <div className="flex items-center gap-2 text-amber-300 font-bold text-sm border-b border-slate-800 pb-3">
            <Server className="w-4 h-4" />
            <span>Local MySQL Server Connection (Windows PC)</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 font-semibold mb-1">MySQL Host</label>
              <input
                type="text"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="127.0.0.1"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono"
                required
              />
            </div>

            <div>
              <label className="block text-slate-400 font-semibold mb-1">Port</label>
              <input
                type="number"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                placeholder="3306"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono"
                required
              />
            </div>

            <div>
              <label className="block text-slate-400 font-semibold mb-1">MySQL Username</label>
              <input
                type="text"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder="root"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono"
                required
              />
            </div>

            <div>
              <label className="block text-slate-400 font-semibold mb-1">
                MySQL Password (blank for XAMPP)
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter MySQL root password"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-slate-400 font-semibold mb-1">Database Name</label>
              <input
                type="text"
                value={database}
                onChange={(e) => setDatabase(e.target.value)}
                placeholder="wcs_inventory"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono"
                required
              />
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 text-[11px] text-slate-400 space-y-1">
            <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              Automatic Database &amp; 22-Table Provisioning
            </div>
            <p>
              Clicking the button below automatically runs <span className="font-mono text-slate-300">CREATE DATABASE IF NOT EXISTS</span>, creates all 22 InnoDB tables (<span className="font-mono text-slate-300">utf8mb4</span> + <span className="font-mono text-slate-300">LONGTEXT</span> for gem photos), and saves all existing inventory/invoices into MySQL on your hard drive.
            </p>
          </div>

          <button
            type="submit"
            disabled={isTesting}
            className="w-full py-2.5 bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold rounded-lg text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-md"
          >
            <Save className="w-4 h-4" />
            <span>
              {isTesting
                ? 'Connecting & Creating MySQL Tables...'
                : 'Connect, Initialize Tables & Sync Local Data to MySQL'}
            </span>
          </button>
        </form>

        {/* Right: Windows 10 & Windows 11 Offline Instructions */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-4 shadow-md">
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm border-b border-slate-800 pb-3">
            <Monitor className="w-4 h-4" />
            <span>Windows 10 &amp; Windows 11 Offline Setup Guide</span>
          </div>

          <ol className="space-y-3 text-xs text-slate-300 list-decimal list-inside leading-relaxed">
            <li>
              <strong className="text-white">Install Prerequisites (Once):</strong> Install{' '}
              <span className="text-amber-300 font-semibold">Node.js 22 LTS (Windows x64)</span> and{' '}
              <span className="text-amber-300 font-semibold">MySQL Community Server 8.x</span> (or XAMPP / MariaDB) on your Windows 10 or Windows 11 PC.
            </li>
            <li>
              <strong className="text-white">Run One-Click Windows Setup:</strong> Double-click{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-amber-300 font-mono">
                SETUP-WINDOWS-OFFLINE.bat
              </code>{' '}
              in the project folder. It installs packages, builds the offline bundle, initializes MySQL schema{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-emerald-300 font-mono">
                database/mysql_schema.sql
              </code>
              , and creates a Desktop shortcut.
            </li>
            <li>
              <strong className="text-white">Daily Offline Launch (Zero Internet Needed):</strong> Double-click{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-amber-300 font-mono">
                START-OFFLINE-PC.bat
              </code>{' '}
              (or the Desktop shortcut). It automatically starts MySQL, launches the local server on{' '}
              <span className="font-mono text-emerald-300">http://localhost:3000</span>, and opens the app in a clean Windows desktop window.
            </li>
            <li>
              <strong className="text-white">Local Hard Drive Backups:</strong> Double-click{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-amber-300 font-mono">
                BACKUP-LOCAL-PC.bat
              </code>{' '}
              or click <em>Save Backup to PC Disk</em> above to archive timestamped <span className="font-mono">.sql</span> and <span className="font-mono">.json</span> files in <span className="font-mono">local_backups\</span>.
            </li>
          </ol>

          <div className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 text-[11px] text-slate-400 flex items-start gap-2">
            <FileCode className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-slate-200 block">Manual MySQL Workbench / phpMyAdmin Import</strong>
              <span>
                You can also import <span className="font-mono text-amber-300">database/mysql_schema.sql</span> directly into MySQL Workbench or XAMPP phpMyAdmin on Windows 10/11.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
