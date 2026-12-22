; Instalador de luchodev: sin preguntas, solo para el usuario actual (no pide permisos de administrador).
Unicode true
!include "MUI2.nsh"
Name "luchodev"
OutFile "${SALIDA}"
InstallDir "$LOCALAPPDATA\Programs\luchodev"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "luchodev ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "luchodev"
VIAddVersionKey "FileDescription" "Instalador de luchodev"
VIAddVersionKey "CompanyName" "luchodev"
VIAddVersionKey "LegalCopyright" "luchodev"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
!define MUI_ICON "${ICONO}"
!define MUI_UNICON "${ICONO}"
!define MUI_FINISHPAGE_RUN "$INSTDIR\luchodev.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir luchodev"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Spanish"
!define REGISTRO "Software\Microsoft\Windows\CurrentVersion\Uninstall\luchodev"

!macro CerrarApp
  ; Cierra luchodev y los programas de su carpeta para poder reemplazar los archivos.
  nsExec::Exec 'taskkill /F /IM luchodev.exe'
  nsExec::Exec 'taskkill /F /IM scrcpy.exe'
  nsExec::Exec 'taskkill /F /IM adb.exe'
  Sleep 800
!macroend

Section
  !insertmacro CerrarApp
  RMDir /r "$INSTDIR"
  SetOutPath "$INSTDIR"
  File /r "${ORIGEN}/*"
  WriteUninstaller "$INSTDIR\Desinstalar luchodev.exe"
  CreateShortcut "$DESKTOP\luchodev.lnk" "$INSTDIR\luchodev.exe"
  CreateShortcut "$SMPROGRAMS\luchodev.lnk" "$INSTDIR\luchodev.exe"
  WriteRegStr HKCU "${REGISTRO}" "DisplayName" "luchodev"
  WriteRegStr HKCU "${REGISTRO}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGISTRO}" "Publisher" "luchodev"
  WriteRegStr HKCU "${REGISTRO}" "DisplayIcon" "$INSTDIR\luchodev.exe"
  WriteRegStr HKCU "${REGISTRO}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGISTRO}" "UninstallString" '"$INSTDIR\Desinstalar luchodev.exe"'
  WriteRegDWORD HKCU "${REGISTRO}" "NoModify" 1
  WriteRegDWORD HKCU "${REGISTRO}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  !insertmacro CerrarApp
  Delete "$DESKTOP\luchodev.lnk"
  Delete "$SMPROGRAMS\luchodev.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${REGISTRO}"
SectionEnd
