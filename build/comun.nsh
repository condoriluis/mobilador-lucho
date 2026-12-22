; Datos comunes de los dos instaladores de Mobilador USB (el completo y el liviano).
Unicode true
!include "MUI2.nsh"
Name "Mobilador USB"
InstallDir "$LOCALAPPDATA\Programs\Mobilador USB"
RequestExecutionLevel user
BrandingText "Mobilador USB ${VERSION}, por luchodev"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Mobilador USB"
VIAddVersionKey "CompanyName" "luchodev"
VIAddVersionKey "LegalCopyright" "luchodev"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
!define MUI_ICON "${ICONO}"
!define MUI_UNICON "${ICONO}"
!define PROGRAMA "$LOCALAPPDATA\Programs\Mobilador USB\Mobilador-USB.exe"
