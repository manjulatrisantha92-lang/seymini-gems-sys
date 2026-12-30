@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title WCS Jewelry & Gemstone POS - Windows 10 / 11 Offline Setup

echo ============================================================================
echo   WCS Jewelry & Gemstone Stock Inventory - Offline Windows 10 / 11 Setup
echo ============================================================================
echo.

:: 1. Check Node.js
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed on this PC.
    echo Please install Node.js 22 LTS (Windows x64) from https://nodejs.org
    echo After installing Node.js, re-run SETUP-WINDOWS-OFFLINE.bat.
    pause
    exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Found Node.js %NODE_VER%

:: 2. Create .env if missing
if not exist ".env" (
    echo.
    echo Creating local MySQL .env configuration...
    set /p MYSQL_HOST="MySQL Host [127.0.0.1]: "
    if "!MYSQL_HOST!"=="" set MYSQL_HOST=127.0.0.1

    set /p MYSQL_PORT="MySQL Port [3306]: "
    if "!MYSQL_PORT!"=="" set MYSQL_PORT=3306

    set /p MYSQL_USER="MySQL Username [root]: "
    if "!MYSQL_USER!"=="" set MYSQL_USER=root

    set /p MYSQL_PASS="MySQL Password (press Enter if empty/XAMPP): "

    set /p MYSQL_DB="MySQL Database Name [wcs_inventory]: "
    if "!MYSQL_DB!"=="" set MYSQL_DB=wcs_inventory

    (
        echo PORT=3000
        echo MYSQL_HOST=!MYSQL_HOST!
        echo MYSQL_PORT=!MYSQL_PORT!
        echo MYSQL_USER=!MYSQL_USER!
        echo MYSQL_PASSWORD=!MYSQL_PASS!
        echo MYSQL_DATABASE=!MYSQL_DB!
    ) > ".env"
    echo [OK] Saved .env configuration.
) else (
    echo [OK] Existing .env found. Keeping current MySQL settings.
)

:: 3. Install dependencies if node_modules is missing
if not exist "node_modules" (
    echo.
    echo Installing Node.js packages...
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
) else (
    echo [OK] node_modules already present.
)

:: 4. Build offline frontend bundle
echo.
echo Building production offline web bundle (dist)...
call npm run build
if errorlevel 1 (
    echo [ERROR] Build failed.
    pause
    exit /b 1
)
echo [OK] Offline bundle built successfully.

:: 5. Ensure local data and backup directories exist
if not exist "local_data" mkdir "local_data"
if not exist "local_backups" mkdir "local_backups"

:: 6. Attempt to start MySQL service if installed on Windows 10/11
net start MySQL80 >nul 2>nul
net start MySQL84 >nul 2>nul
net start MySQL >nul 2>nul
net start MariaDB >nul 2>nul

:: 7. Optional: Import database\mysql_schema.sql if mysql.exe is found
set "MYSQL_EXE="
where mysql >nul 2>nul && set "MYSQL_EXE=mysql"
if "%MYSQL_EXE%"=="" if exist "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe" set "MYSQL_EXE=C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe"
if "%MYSQL_EXE%"=="" if exist "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" set "MYSQL_EXE=C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe"
if "%MYSQL_EXE%"=="" if exist "C:\xampp\mysql\bin\mysql.exe" set "MYSQL_EXE=C:\xampp\mysql\bin\mysql.exe"

if not "%MYSQL_EXE%"=="" (
    echo.
    echo Found MySQL client: "%MYSQL_EXE%"
    echo Note: Even if skipped here, the app auto-creates all 22 MySQL tables on first launch.
)

:: 8. Create Windows 10 / 11 Desktop Shortcut
echo.
echo Creating Desktop Shortcut ("WCS Jewelry & Gem POS")...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\WCS Jewelry & Gem POS.lnk'); $s.TargetPath = '%~dp0START-OFFLINE-PC.bat'; $s.WorkingDirectory = '%~dp0'; $s.Description = 'WCS Jewelry & Gemstone Offline POS System'; $s.Save()" >nul 2>nul
if %errorlevel%==0 (
    echo [OK] Desktop shortcut created!
) else (
    echo [INFO] You can start the system anytime using START-OFFLINE-PC.bat
)

echo.
echo ============================================================================
echo   SETUP COMPLETE! Double-click "START-OFFLINE-PC.bat" or the Desktop icon.
echo ============================================================================
pause
