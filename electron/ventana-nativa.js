'use strict';
// Mueve y cambia de tamaño la ventana de scrcpy al instante, con las funciones de ventanas de Windows.
// Solo existe en Windows. Si algo falla al cargarlo, la app sigue funcionando: recoloca la ventana reabriendo el video.
let api = null;

function cargar() {
  if (api !== null) return api;
  api = false;
  if (process.platform !== 'win32') return api;
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    api = {
      buscar: user32.func('void *FindWindowW(const char16_t *clase, const char16_t *titulo)'),
      colocar: user32.func('bool SetWindowPos(void *ventana, void *despues, int x, int y, int ancho, int alto, uint32_t opciones)'),
      existe: user32.func('bool IsWindow(void *ventana)'),
    };
  } catch { api = false; }
  return api;
}

const SIN_ORDEN = 0x0004, SIN_ACTIVAR = 0x0010; // no cambia qué ventana va delante ni le da el teclado

module.exports = {
  disponible: () => !!cargar(),
  /** La ventana con ese título exacto, o null. */
  buscar(titulo) {
    const a = cargar();
    if (!a) return null;
    try { return a.buscar(null, titulo) || null; } catch { return null; }
  },
  /** Pone la ventana en ese rectángulo (píxeles reales). Devuelve false si ya no existe o no se pudo. */
  colocar(ventana, r) {
    const a = cargar();
    if (!a || !ventana) return false;
    try { return !!a.existe(ventana) && !!a.colocar(ventana, null, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), SIN_ORDEN | SIN_ACTIVAR); } catch { return false; }
  },
};
