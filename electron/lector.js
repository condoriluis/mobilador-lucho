'use strict';
// Carga el lector del teclado y el mouse (motor/lector.c) dentro de este programa, que es el de la ventana del juego: es la
// única forma de que Windows entregue el movimiento completo. Si no se puede, el motor lee por su cuenta, como antes.
const path = require('node:path');
const fs = require('node:fs');

let atender = null;
function cargar(carpeta) {
  if (atender !== null) return atender;
  atender = false;
  const dll = path.join(carpeta, 'lector.dll');
  if (process.platform !== 'win32' || !fs.existsSync(dll)) return atender;
  try { atender = require('koffi').load(dll).func('int lector_atender(unsigned long long destino)'); } catch { atender = false; }
  return atender;
}
module.exports = {
  /** Pasa lo que se pulse y se mueva al motor que tiene ese buzón. Con 0 deja de escuchar. Devuelve si lo consiguió. */
  atender(carpeta, buzon) { try { const f = cargar(carpeta); return !!f && f(BigInt(buzon || 0)) === 1; } catch { return false; } },
};
