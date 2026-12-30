; ============================================================================
; WCS Jewelry & Gemstone Stock Inventory - Windows 10 / 11 Offline Setup.exe
; Compiled with NSIS (Nullsoft Scriptable Install System)
; ============================================================================

Unicode True
!include "MUI2.nsh"
!include "LogicLib.nsh"

!define APP_NAME "WCS Jewelry & Gemstone POS"
!define APP_PUBLISHER "WCS Gems & Fine Jewelry"
!define APP_VERSION "4.2.0"
!define APP_DIR_NAME "WCS-Gems-POS"
!define UNINSTALL_REG_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\WCSGemsPOS"

Name "${APP_NAME} v${APP_VERSION}"
OutFile "..\public\downloads\WCS-Gems-POS-Setup.exe"
InstallDir "C:\${APP_DIR_NAME}"
InstallDirRegKey HKCU "Software\${APP_DIR_NAME}" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma

; Modern UI Configuration
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Welcome to ${APP_NAME} Setup"
!define MUI_WELCOMEPAGE_TEXT "This wizard will install ${APP_NAME} (Offline Windows 10 & 11 Edition with Local MySQL support) on your computer.$\r$\n$\r$\nAll inventory, invoices, certificates, and photos will be stored locally on your PC.$\r$\n$\r$\nClick Next to continue."
!define MUI_FINISHPAGE_RUN "$INSTDIR\START-OFFLINE-PC.bat"
!define MUI_FINISHPAGE_RUN_TEXT "Launch ${APP_NAME} now"
!define MUI_FINISHPAGE_SHOWREADME "$INSTDIR\README-WINDOWS-OFFLINE.md"
!define MUI_FINISHPAGE_SHOWREADME_TEXT "View Offline MySQL Setup Guide"

; Installer Pages
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

; Uninstaller Pages
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "MainApplication" SecMain
  SetOutPath "$INSTDIR"

  ; Install all staged offline application files
  File /r "stage\*.*"

  ; Ensure local storage directories exist
  CreateDirectory "$INSTDIR\local_data"
  CreateDirectory "$INSTDIR\local_backups"

  ; Create default .env if none exists
  IfFileExists "$INSTDIR\.env" SkipEnvCreate
    CopyFiles /SILENT "$INSTDIR\.env.example" "$INSTDIR\.env"
  SkipEnvCreate:

  ; Write installation path and uninstaller
  WriteRegStr HKCU "Software\${APP_DIR_NAME}" "InstallDir" "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  ; Register in Windows Add/Remove Programs
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayName" "${APP_NAME} (Offline MySQL)"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegDWORD HKCU "${UNINSTALL_REG_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_REG_KEY}" "NoRepair" 1

  ; Start Menu Shortcuts
  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\START-OFFLINE-PC.bat" "" "$SYSDIR\SHELL32.dll" 13
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\Configure MySQL & Setup.lnk" "$INSTDIR\SETUP-WINDOWS-OFFLINE.bat"
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\Backup Local Database.lnk" "$INSTDIR\BACKUP-LOCAL-PC.bat"
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\Uninstall ${APP_NAME}.lnk" "$INSTDIR\Uninstall.exe"

  ; Desktop Shortcut
  CreateShortCut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\START-OFFLINE-PC.bat" "" "$SYSDIR\SHELL32.dll" 13

  ; Check if Node.js is installed on the Windows PC
  nsExec::ExecToStack 'cmd.exe /c where node'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_ICONINFORMATION|MB_OK "Installation complete!$\r$\n$\r$\nNote: Node.js 22 LTS is required to run the local offline server. Please install Node.js (and MySQL Server / XAMPP) on this Windows PC, then double-click the '${APP_NAME}' Desktop icon."
  ${EndIf}
SectionEnd

Section "Uninstall"
  ; Remove shortcuts
  Delete "$DESKTOP\${APP_NAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APP_NAME}"

  ; Remove application files (preserve local_data & local_backups so user data is safe)
  RMDir /r "$INSTDIR\dist"
  RMDir /r "$INSTDIR\server"
  RMDir /r "$INSTDIR\database"
  RMDir /r "$INSTDIR\node_modules"
  Delete "$INSTDIR\server.ts"
  Delete "$INSTDIR\package.json"
  Delete "$INSTDIR\.env.example"
  Delete "$INSTDIR\START-OFFLINE-PC.bat"
  Delete "$INSTDIR\SETUP-WINDOWS-OFFLINE.bat"
  Delete "$INSTDIR\BACKUP-LOCAL-PC.bat"
  Delete "$INSTDIR\README-WINDOWS-OFFLINE.md"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"

  ; Clean registry keys
  DeleteRegKey HKCU "${UNINSTALL_REG_KEY}"
  DeleteRegKey HKCU "Software\${APP_DIR_NAME}"
SectionEnd
