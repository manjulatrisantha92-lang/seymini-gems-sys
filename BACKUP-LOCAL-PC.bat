@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title WCS Offline PC - Local MySQL & JSON Backup

if not exist "local_backups" mkdir "local_backups"

for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HH-mm-ss"') do set STAMP=%%i

echo ============================================================================
echo   Creating Local Backup on Windows PC (%STAMP%)
echo ============================================================================
echo.

:: Trigger running local server backup if active on port 3000
powershell -NoProfile -Command "try { $r = Invoke-RestMethod -Uri 'http://localhost:3000/api/mysql/backup-local' -Method Post -ContentType 'application/json' -Body '{}'; Write-Host ('[OK] Saved SQL Backup: ' + $r.sqlPath); Write-Host ('[OK] Saved JSON Backup: ' + $r.jsonPath) } catch { Write-Host '[INFO] Local server is not running on port 3000. Copying local_data files...' }"

if exist "local_data\wcs_local_db.json" (
    copy /y "local_data\wcs_local_db.json" "local_backups\wcs_local_db_%STAMP%.json" >nul
    echo [OK] Copied local_data\wcs_local_db.json to local_backups\wcs_local_db_%STAMP%.json
)

echo.
echo Backups are stored locally in: %~dp0local_backups\
pause
