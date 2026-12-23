#!/bin/sh
# Compila el servicio para los procesadores de Android y lo deja, junto con scrcpy-server, en los assets de la app.
# Necesita el NDK de Android (ANDROID_NDK_LATEST_HOME, ANDROID_NDK_HOME o $ANDROID_HOME/ndk/<versión>) y haber
# descargado scrcpy antes (npm run scrcpy, en la raíz).
set -eu
AQUI=$(cd "$(dirname "$0")" && pwd)
RAIZ=$(cd "$AQUI/../.." && pwd)
ASSETS="$AQUI/../app/src/main/assets"
NDK="${ANDROID_NDK_LATEST_HOME:-${ANDROID_NDK_HOME:-}}"
if [ -z "$NDK" ] || [ ! -d "$NDK" ]; then NDK=$(ls -d "${ANDROID_HOME:-/nonexistent}"/ndk/* 2>/dev/null | sort -V | tail -n 1); fi
[ -n "$NDK" ] && [ -d "$NDK" ] || { echo "No se encontró el NDK de Android."; exit 1; }
CLANG="$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin/clang"
[ -x "$CLANG" ] || { echo "No se encontró clang en $NDK."; exit 1; }
VERSION_SCRCPY=$(node -p "require('$RAIZ/package.json').scrcpy.version")

# Antes de nada, las pruebas de la lógica (en este mismo equipo).
cc -O2 -Wall -Wextra -Wno-unused-function -Wno-unused-variable -DPRUEBA -o "$AQUI/prueba-mobilador" "$AQUI/mobilador.c"
node "$AQUI/prueba.mjs" "$AQUI/prueba-mobilador"
rm -f "$AQUI/prueba-mobilador"

for PAR in arm64-v8a:aarch64-linux-android26 armeabi-v7a:armv7a-linux-androideabi26 x86_64:x86_64-linux-android26; do
  ABI=${PAR%%:*}; OBJETIVO=${PAR##*:}
  "$CLANG" --target="$OBJETIVO" -O2 -Wall -Wextra -fPIE -pie -DVERSION_SCRCPY="\"$VERSION_SCRCPY\"" -o "$ASSETS/servicio-$ABI" "$AQUI/mobilador.c"
  echo "servicio-$ABI: $(wc -c < "$ASSETS/servicio-$ABI") bytes"
done
cp "$RAIZ/vendor/scrcpy/scrcpy-server" "$ASSETS/scrcpy-server.jar"
echo "scrcpy-server $VERSION_SCRCPY copiado."
