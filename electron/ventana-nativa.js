'use strict';
// Lo que Electron no puede hacer con la ventana de scrcpy, que es de otro programa: moverla al instante, saber si está
// delante y traerla. Solo existe en Windows. Si algo falla al cargarlo, la app sigue funcionando sin ello.
let api = null;

function cargar() {
  if (api !== null) return api;
  api = false;
  if (process.platform !== 'win32') return api;
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll'), kernel32 = koffi.load('kernel32.dll');
    // Las ventanas se tratan como números, para poder compararlas entre sí.
    api = {
      buscar: user32.func('intptr_t FindWindowW(const char16_t *clase, const char16_t *titulo)'),
      colocar: user32.func('bool SetWindowPos(intptr_t ventana, intptr_t despues, int x, int y, int ancho, int alto, uint32_t opciones)'),
      existe: user32.func('bool IsWindow(intptr_t ventana)'),
      minimizada: user32.func('bool IsIconic(intptr_t ventana)'),
      mostrar: user32.func('bool ShowWindow(intptr_t ventana, int modo)'),
      mostrarLuego: user32.func('bool ShowWindowAsync(intptr_t ventana, int modo)'),
      estilo: user32.func('int GetWindowLongW(intptr_t ventana, int cual)'),
      delante: user32.func('intptr_t GetForegroundWindow()'),
      traer: user32.func('bool SetForegroundWindow(intptr_t ventana)'),
      hiloDe: user32.func('uint32_t GetWindowThreadProcessId(intptr_t ventana, void *proceso)'),
      unir: user32.func('bool AttachThreadInput(uint32_t uno, uint32_t otro, bool unir)'),
      miHilo: kernel32.func('uint32_t GetCurrentThreadId()'),
    };
  } catch { api = false; }
  return api;
}

const SIN_TAMANO = 0x0001, SIN_MOVER = 0x0002, SIN_ORDEN = 0x0004, SIN_ACTIVAR = 0x0010;
// La ventana es de otro programa: sin esto, este se quedaría parado (y los toques con él) hasta que aquel contestara.
const SIN_ESPERAR = 0x4000;
const ESTILO_EXTRA = -20, ENCIMA_DE_TODO = 0x0008;
const SIEMPRE_ENCIMA = -1, NORMAL = -2, MOSTRAR_SIN_ACTIVAR = 4, MINIMIZAR = 6;
const numero = (m) => (m.length >= 8 ? m.readBigInt64LE(0) : BigInt(m.readInt32LE(0)));
const probar = (fn, si = false) => { const a = cargar(); if (!a) return si; try { return fn(a); } catch { return si; } };

module.exports = {
  disponible: () => !!cargar(),
  /** La ventana con ese título exacto, o null. */
  buscar: (titulo) => probar((a) => a.buscar(null, titulo) || null, null),
  /** Pone la ventana en ese rectángulo (píxeles reales). Devuelve false si ya no existe o no se pudo. Minimizada no se toca. */
  colocar: (ventana, r) => !!ventana && probar((a) => !!a.existe(ventana) && (!!a.minimizada(ventana) || !!a.colocar(ventana, 0, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), SIN_ORDEN | SIN_ACTIVAR | SIN_ESPERAR))),
  /** ¿Es la ventana en la que está el usuario ahora? */
  estaDelante: (ventana) => !!ventana && probar((a) => BigInt(a.delante()) === BigInt(ventana)),
  /** ¿Está el usuario en otro programa? `manejador` es nuestra ventana y `ventana` la del video. Entre una y otra puede no haber ninguna. */
  estaFuera: (manejador, ventana) => probar((a) => { const d = BigInt(a.delante() || 0); return d !== 0n && d !== numero(manejador) && d !== BigInt(ventana || 0); }),
  minimizada: (ventana) => !!ventana && probar((a) => !!a.minimizada(ventana)),
  minimizar: (ventana) => !!ventana && probar((a) => !!a.mostrarLuego(ventana, MINIMIZAR)),
  /** La pone por delante de las demás, sin darle el teclado y sin dejarla «siempre encima». */
  subir: (ventana) => !!ventana && probar((a) => {
    if (a.minimizada(ventana)) a.mostrar(ventana, MOSTRAR_SIN_ACTIVAR);
    const quieta = SIN_TAMANO | SIN_MOVER | SIN_ACTIVAR;
    a.colocar(ventana, SIEMPRE_ENCIMA, 0, 0, 0, 0, quieta);
    return !!a.colocar(ventana, NORMAL, 0, 0, 0, 0, quieta);
  }),
  /** «Siempre encima» mientras se juega a pantalla completa, para tapar la barra de tareas. */
  encima: (ventana) => !!ventana && probar((a) => !!a.colocar(ventana, SIEMPRE_ENCIMA, 0, 0, 0, 0, SIN_TAMANO | SIN_MOVER | SIN_ACTIVAR)),
  /** Deja de estar encima y se pone justo detrás de la ventana en la que está el usuario. */
  bajar: (ventana) => !!ventana && probar((a) => {
    const quieta = SIN_TAMANO | SIN_MOVER | SIN_ACTIVAR, actual = a.delante();
    a.colocar(ventana, NORMAL, 0, 0, 0, 0, quieta);
    // Detrás de una ventana «siempre encima» (el menú Inicio, por ejemplo) volvería a quedar encima: ahí basta con lo anterior.
    if (!actual || BigInt(actual) === BigInt(ventana) || a.estilo(actual, ESTILO_EXTRA) & ENCIMA_DE_TODO) return true;
    return !!a.colocar(ventana, actual, 0, 0, 0, 0, quieta);
  }),
  /** Da el teclado a una ventana nuestra. Windows solo lo permite a quien ya lo tiene: por eso se une un instante a él. */
  activar: (manejador) => probar((a) => {
    const ventana = numero(manejador);
    const actual = a.hiloDe(a.delante(), null), mio = a.miHilo(), unido = !!actual && actual !== mio && a.unir(mio, actual, true);
    try { return !!a.traer(ventana); } finally { if (unido) a.unir(mio, actual, false); }
  }),
};
