; ============================================================================
; WCS Jewelry & Gemstone POS - Standalone Windows 10/11 Electron Setup.exe
; Compiled natively with NSIS (Nullsoft Scriptable Install System)
; ============================================================================

Unicode True
!include "MUI2.nsh"
!include "LogicLib.nsh"

!define APP_NAME "WCS Gems POS"
!define APP_FULL_NAME "WCS Jewelry & Gemstone Stock Inventory & POS"
!define APP_PUBLISHER "WCS Gems & Fine Jewelry"
!define APP_VERSION "1.0.0"
!define APP_EXE "WCS Gems POS.exe"
!define UNINSTALL_REG_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\WCSGemsPOS"

Name "${APP_NAME} v${APP_VERSION}"
OutFile "..\dist-electron\WCS-Gems-POS-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\WCS-Gems-POS"
InstallDirRegKey HKCU "Software\WCSGemsPOS" "InstallDir"
RequestExecutionLevel user
SetCompressor zlib

; Modern UI Configuration
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Welcome to ${APP_FULL_NAME} Setup"
!define MUI_WELCOMEPAGE_TEXT "This wizard installs ${APP_NAME} (Offline Desktop Edition with Local MySQL support) onto your Windows 10 or Windows 11 computer.$\r$\n$\r$\nNo internet connection or Node.js installation is required to run this software.$\r$\n$\r$\nClick Next to continue."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Launch ${APP_NAME} now"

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

  ; Install complete standalone Electron win-unpacked runtime & offline app
  File /r "..\dist-electron\win-unpacked\*.*"

  ; Save install location & create Uninstaller
  WriteRegStr HKCU "Software\WCSGemsPOS" "InstallDir" "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  ; Register in Windows Add/Remove Programs
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayName" "${APP_FULL_NAME} (Offline Desktop)"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegDWORD HKCU "${UNINSTALL_REG_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_REG_KEY}" "NoRepair" 1

  ; Start Menu Shortcuts
  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\Uninstall ${APP_NAME}.lnk" "$INSTDIR\Uninstall.exe"

  ; Desktop Shortcut
  CreateShortCut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
SectionEnd

Section "Uninstall"
  ; Remove shortcuts
  Delete "$DESKTOP\${APP_NAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APP_NAME}"

  ; Remove unpacked Electron application files (user database in AppData & MySQL stays safe)
  RMDir /r "$INSTDIR\locales"
  RMDir /r "$INSTDIR\resources"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.pak"
  Delete "$INSTDIR\*.bin"
  Delete "$INSTDIR\*.dat"
  Delete "$INSTDIR\*.json"
  Delete "$INSTDIR\*.txt"
  Delete "$INSTDIR\*.html"
  Delete "$INSTDIR\${APP_EXE}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"

  ; Remove registry keys
  DeleteRegKey HKCU "${UNINSTALL_REG_KEY}"
  DeleteRegKey HKCU "Software\WCSGemsPOS"
SectionEnd
