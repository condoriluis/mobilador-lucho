; Instalador liviano de Mobilador USB: pesa muy poco y descarga los componentes al abrirlo.
; Baja el instalador completo de esta misma versión, comprueba su huella SHA-256 y lo ejecuta en silencio.
; Necesita internet. Sin internet se usa el instalador completo.
!include "comun.nsh"
OutFile "${SALIDA}"
SetCompressor lzma
VIAddVersionKey "FileDescription" "Instalador de Mobilador USB"
!addplugindir /x86-unicode "${COMPLEMENTOS}"
!define MUI_FINISHPAGE_RUN "${PROGRAMA}"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir Mobilador USB"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_LANGUAGE "Spanish"

Section
  InitPluginsDir
  StrCpy $R0 "$PLUGINSDIR\componentes.exe"

  ; La descarga se ve en esta misma ventana, con su barra de avance; si se corta, ofrece reintentar.
  DetailPrint "Descargando componentes (${TAMANO} MB)…"
  inetc::get /CAPTION "Mobilador USB" /RESUME "Se cortó la conexión. ¿Quieres reintentar?" \
    /TRANSLATE "Descargando componentes…" "Conectando…" "segundo" "minuto" "hora" "s" "%d kB (%d %%) de %d kB, a %d.%01d kB/s" " (faltan %d %s%s)" \
    "${URL}" "$R0" /END
  Pop $0
  StrCmp $0 "OK" +3
    MessageBox MB_ICONSTOP "No se pudieron descargar los componentes ($0).$\r$\n$\r$\nRevisa tu conexión a internet y vuelve a intentarlo." /SD IDOK
    Abort "No se pudieron descargar los componentes."

  ; No se ejecuta nada que no sea exactamente el archivo publicado con esta versión.
  DetailPrint "Comprobando los componentes…"
  nsExec::Exec 'cmd /c certutil -hashfile "$R0" SHA256 | findstr /i /c:"${HUELLA}"'
  Pop $0
  StrCmp $0 "0" +4
    Delete "$R0"
    MessageBox MB_ICONSTOP "Los componentes descargados no son los esperados y se descartaron.$\r$\n$\r$\nVuelve a descargar el instalador desde la página oficial." /SD IDOK
    Abort "Los componentes no pasaron la comprobación."

  DetailPrint "Instalando Mobilador USB…"
  ExecWait '"$R0" /S' $0
  Delete "$R0"
  StrCmp $0 "0" +3
    MessageBox MB_ICONSTOP "La instalación no terminó bien (código $0)." /SD IDOK
    Abort "La instalación no terminó bien."
  DetailPrint "Listo."
SectionEnd
