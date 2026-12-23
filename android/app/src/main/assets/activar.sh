#!/system/bin/sh
# Activa el servicio de Mobilador USB en el celular. Se ejecuta desde una PC, con el celular conectado por USB y la
# depuración USB activada. Lo hace por ti Mobilador USB para PC (botón «Activar en el celular»); a mano sería:
#   adb shell sh /storage/emulated/0/Android/data/dev.luchodev.mobilador/files/activar.sh
# Hay que repetirlo cada vez que el celular se reinicia. Para detenerlo: el mismo comando con «parar» al final.
PAQUETE=dev.luchodev.mobilador
ORIGEN=$(dirname "$0")
DIR=/data/local/tmp/mobilador
PUERTO=27631
case "$(id -u)" in 0|2000) ;; *) echo "Esto se ejecuta desde la PC, con adb."; exit 1;; esac
mkdir -p "$DIR" || { echo "No se pudo preparar la carpeta del servicio."; exit 1; }

# Se detiene el que hubiera de antes.
if [ -f "$DIR/pid" ]; then kill "$(cat "$DIR/pid")" 2>/dev/null; sleep 1; fi
pkill -f "$DIR/servicio" 2>/dev/null
rm -f "$DIR/pid"
if [ "$1" = "parar" ]; then echo "Mobilador USB detenido."; exit 0; fi

# Los programas los deja la app en su carpeta al abrirla.
if ! cp -f "$ORIGEN/servicio" "$DIR/servicio" 2>/dev/null || ! cp -f "$ORIGEN/scrcpy-server.jar" "$DIR/scrcpy-server.jar" 2>/dev/null; then
  echo "Abre una vez la app Mobilador USB en el celular y vuelve a activar."; exit 1
fi
chmod 755 "$DIR/servicio"; chmod 644 "$DIR/scrcpy-server.jar"

# La llave la crea la app y solo se la entrega a esta consola: así ninguna otra app puede dar órdenes al servicio.
LLAVE=$(content read --uri "content://$PAQUETE.llave/llave" 2>/dev/null | head -n 1 | tr -cd 'a-f0-9')
if [ "${#LLAVE}" -lt 16 ]; then echo "Abre una vez la app Mobilador USB en el celular y vuelve a activar."; exit 1; fi
( umask 077; printf '%s\n' "$LLAVE" > "$DIR/llave" )

exec "$DIR/servicio" "$DIR" "$PUERTO"
