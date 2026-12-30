@echo off
setlocal
cd /d "%~dp0"
title WCS Jewelry & Gemstone Stock Inventory (Offline PC Server)

echo ============================================================================
echo   Starting WCS Jewelry & Gemstone Stock Inventory (Offline Windows Mode)
echo ============================================================================
echo.

:: Attempt to start common Windows 10/11 MySQL services silently
net start MySQL80 >nul 2>nul
net start MySQL84 >nul 2>nul
net start MySQL >nul 2>nul
net start MariaDB >nul 2>nul

set PORT=3000

:: Launch browser in clean Desktop App window after 2 seconds
start "" /b cmd /c "timeout /t 2 /nobreak >nul && (where msedge >nul 2>nul && start msedge --app=http://localhost:3000 || (where chrome >nul 2>nul && start chrome --app=http://localhost:3000 || start http://localhost:3000))"

:: Run production offline build if dist exists, otherwise start dev server
if exist "dist\index.html" (
    set NODE_ENV=production
    echo Serving production offline build on http://localhost:3000
    echo Data saves locally to MySQL and .\local_data\
    echo Keep this window open while using the POS system. Press Ctrl+C to stop.
    echo.
    if exist "server.mjs" (
        node server.mjs
    ) else (
        node server.ts
    )
) else (
    echo Starting local server on http://localhost:3000 ...
    call npm run dev
)

pause
