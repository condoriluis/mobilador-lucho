; Instalador completo de Mobilador USB: lleva todo dentro y no necesita internet.
; Instala sin preguntas, solo para el usuario actual (no pide permisos de administrador).
; Con /S instala en silencio: así lo usa el instalador liviano después de descargarlo.
!include "comun.nsh"
OutFile "${SALIDA}"
SetCompressor /SOLID lzma
VIAddVersionKey "FileDescription" "Instalador de Mobilador USB"
!define MUI_FINISHPAGE_RUN "${PROGRAMA}"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir Mobilador USB"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Spanish"
!define REGISTRO "Software\Microsoft\Windows\CurrentVersion\Uninstall\Mobilador USB"

!macro CerrarApp
  ; Cierra la app y los programas de su carpeta para poder reemplazar los archivos.
  nsExec::Exec 'taskkill /F /IM Mobilador-USB.exe'
  nsExec::Exec 'taskkill /F /IM luchodev.exe'
  nsExec::Exec 'taskkill /F /IM scrcpy.exe'
  nsExec::Exec 'taskkill /F /IM adb.exe'
  Sleep 800
!macroend

Section
  !insertmacro CerrarApp
  ; Las primeras versiones se llamaban «luchodev»: se retira esa instalación. Los ajustes y perfiles se conservan.
  RMDir /r "$LOCALAPPDATA\Programs\luchodev"
  Delete "$DESKTOP\luchodev.lnk"
  Delete "$SMPROGRAMS\luchodev.lnk"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\luchodev"

  RMDir /r "$INSTDIR"
  SetOutPath "$INSTDIR"
  File /r "${ORIGEN}/*"
  WriteUninstaller "$INSTDIR\Desinstalar Mobilador USB.exe"
  CreateShortcut "$DESKTOP\Mobilador USB.lnk" "$INSTDIR\Mobilador-USB.exe"
  CreateShortcut "$SMPROGRAMS\Mobilador USB.lnk" "$INSTDIR\Mobilador-USB.exe"
  WriteRegStr HKCU "${REGISTRO}" "DisplayName" "Mobilador USB"
  WriteRegStr HKCU "${REGISTRO}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGISTRO}" "Publisher" "luchodev"
  WriteRegStr HKCU "${REGISTRO}" "DisplayIcon" "$INSTDIR\Mobilador-USB.exe"
  WriteRegStr HKCU "${REGISTRO}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGISTRO}" "UninstallString" '"$INSTDIR\Desinstalar Mobilador USB.exe"'
  WriteRegDWORD HKCU "${REGISTRO}" "NoModify" 1
  WriteRegDWORD HKCU "${REGISTRO}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  !insertmacro CerrarApp
  Delete "$DESKTOP\Mobilador USB.lnk"
  Delete "$SMPROGRAMS\Mobilador USB.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${REGISTRO}"
SectionEnd
