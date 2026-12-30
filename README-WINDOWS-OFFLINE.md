# Windows 10 & Windows 11 Offline PC + Local MySQL Setup Guide

This system is configured to run **100% offline** on any **Windows 10 or Windows 11** computer with all inventory, invoices, gemstones, photos, workshop orders, and certificates stored locally on your PC inside **MySQL** (with automatic local hard-drive backup in `local_data\` and `local_backups\`).

---

## 1. Prerequisites (One-Time Install on Windows 10 / 11)

1. **Node.js 22 LTS (Windows 64-bit)**
   - Download the Windows `.msi` installer from `https://nodejs.org` (or transfer the installer via USB to the offline PC) and install with default options.
2. **MySQL Server (Local Database)** — Choose any one of:
   - **MySQL Community Server 8.0 / 8.4** (Windows MSI Installer — installs MySQL as a Windows service `MySQL80` or `MySQL84`), **OR**
   - **XAMPP for Windows** (Start **MySQL** from XAMPP Control Panel; default user `root`, blank password), **OR**
   - **MariaDB / WampServer**.

---

## 2. Option A: Install via Windows `WCS-Gems-POS-Setup.exe` (Recommended)

1. Download **`WCS-Gems-POS-Setup.exe`** directly from inside the app under **System Overview → Management & Administration → Offline PC & MySQL DB → Download Setup.exe** (or from `public\downloads\WCS-Gems-POS-Setup.exe`).
2. Double-click **`WCS-Gems-POS-Setup.exe`** on your Windows 10 or Windows 11 PC.
3. Follow the Install Wizard (default folder: `C:\WCS-Gems-POS`). It installs the offline bundle, production runtime packages, MySQL schema, Desktop shortcut, Start Menu shortcuts, and Windows Uninstaller (`Uninstall.exe`).
4. Double-click the **"WCS Jewelry & Gemstone POS"** Desktop icon to launch offline!

> Developers can rebuild the `.exe` anytime by running: `npm run build:windows-exe`

---

## 3. Option B: One-Click Batch Setup (From Project Folder)

1. Copy this entire project folder onto the Windows PC (for example, `C:\WCS-Gems-POS\`).
2. Double-click **`SETUP-WINDOWS-OFFLINE.bat`**.
3. When prompted, enter your local MySQL details (or press **Enter** to use defaults):
   - **Host**: `127.0.0.1`
   - **Port**: `3306`
   - **Username**: `root`
   - **Password**: *(your MySQL root password, or press Enter if blank for XAMPP)*
   - **Database**: `wcs_inventory`
4. The script automatically installs dependencies, builds the offline production bundle (`dist\`), and creates a **"WCS Jewelry & Gem POS"** shortcut on your Windows Desktop.

---

## 3. Daily Offline Launch (Zero Internet Required)

- Double-click the **"WCS Jewelry & Gem POS"** icon on your Desktop (or run **`START-OFFLINE-PC.bat`**).
- It automatically:
  1. Starts the Windows MySQL service (if stopped).
  2. Starts the local Node.js + Express + MySQL server on `http://localhost:3000`.
  3. Opens the application in a clean desktop app window (Microsoft Edge / Chrome `--app` mode).
- On first launch, the server automatically runs `CREATE DATABASE IF NOT EXISTS wcs_inventory` and creates all **22 MySQL tables** (using `utf8mb4` and `LONGTEXT` so high-resolution gem photos, letterhead JPGs, and certificate JPGs save safely).
- You can also configure or verify MySQL anytime inside the app under **System Overview -> Management & Administration -> Offline PC & MySQL DB**.

---

## 4. Manual SQL Import (Optional)

If you prefer to create the database manually in **MySQL Workbench** or **XAMPP phpMyAdmin**, import:
- `database\mysql_schema.sql`

---

## 5. Local Hard-Drive Backups

- Double-click **`BACKUP-LOCAL-PC.bat`** anytime, or open **Offline PC & MySQL DB** in the app and click **Save Backup to PC Disk**.
- Timestamped `.sql` (MySQL dump) and `.json` backup files are saved directly inside `local_backups\` on your hard drive. Copy that folder to a USB drive periodically for safe off-PC archiving.
