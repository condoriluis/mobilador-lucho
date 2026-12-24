'use strict';
// Lee el movimiento del mouse directamente de Windows (Raw Input), sin pasar por la ventana del juego.
//
// Una ventana recibe el movimiento una vez por cuadro de pantalla: unas 60 veces por segundo, y sin coincidir con los
// cuadros del juego, así que unos giran más y otros menos y la cámara va a tirones. Aquí llega tal como lo manda el mouse
// y se entrega a ritmo constante. Corre en un proceso aparte: ni la interfaz ni el resto del programa pueden frenarlo.
//
// Mensajes que recibe: { activo: true | false }. Los que manda: { listo: true | false } y { dx, dy }.
const RITMO_MS = 6;

function abrir() {
  if (process.platform !== 'win32') return null;
  const koffi = require('koffi');
  const u = koffi.load('user32.dll');
  const f = {
    crear: u.func('intptr_t CreateWindowExW(uint32_t ex, const char16_t *clase, const char16_t *titulo, uint32_t estilo, int x, int y, int w, int h, intptr_t padre, intptr_t menu, intptr_t modulo, void *dato)'),
    registrar: u.func('bool RegisterRawInputDevices(void *lista, uint32_t cuantos, uint32_t tamano)'),
    esperar: u.func('uint32_t MsgWaitForMultipleObjectsEx(uint32_t n, void *objetos, uint32_t ms, uint32_t que, uint32_t modo)'),
    mirar: u.func('bool PeekMessageW(void *msg, intptr_t ventana, uint32_t desde, uint32_t hasta, uint32_t quitar)'),
    despachar: u.func('intptr_t DispatchMessageW(void *msg)'),
    datos: u.func('uint32_t GetRawInputData(intptr_t entrada, uint32_t orden, void *destino, void *tamano, uint32_t cabecera)'),
  };
  const ventana = f.crear(0, 'STATIC', 'Mobilador USB (raton)', 0, 0, 0, 0, 0, -3, 0, 0, null); // -3: ventana solo de mensajes
  if (!ventana) throw new Error('sin ventana de mensajes');
  // RAWINPUTDEVICE (64 bits): página u16, uso u16, opciones u32, ventana i64.
  const registrar = (opciones, destino) => {
    const b = Buffer.alloc(16);
    b.writeUInt16LE(1, 0); b.writeUInt16LE(2, 2); b.writeUInt32LE(opciones, 4); b.writeBigInt64LE(BigInt(destino), 8);
    return f.registrar(b, 1, 16);
  };
  const msg = Buffer.alloc(48), dato = Buffer.alloc(128), tamano = Buffer.alloc(4);
  return {
    /** 0x100: también cuando la ventana activa es otra (la del juego). */
    encender: () => registrar(0x100, ventana),
    apagar: () => registrar(1, 0),
    /** Espera como mucho `ms` y suma todo lo que se movió. */
    leer(ms) {
      f.esperar(0, null, ms, 0x04ff, 4);
      let dx = 0, dy = 0, n = 0;
      while (f.mirar(msg, 0, 0, 0, 1)) {
        if (msg.readUInt32LE(8) === 0x00ff) { // WM_INPUT
          tamano.writeUInt32LE(dato.length, 0);
          const leido = f.datos(msg.readBigInt64LE(24), 0x10000003, dato, tamano, 24);
          // RAWINPUT (64 bits): tipo 0 = mouse; en el 24, las opciones (bit 0 = posición absoluta); X en el 36 e Y en el 40.
          if (leido >= 48 && leido < 0xffffffff && dato.readUInt32LE(0) === 0 && !(dato.readUInt16LE(24) & 1)) { dx += dato.readInt32LE(36); dy += dato.readInt32LE(40); n++; }
        }
        f.despachar(msg);
      }
      return { dx, dy, n };
    },
  };
}

module.exports = { abrir, RITMO_MS };

if (process.parentPort) {
  const puerto = process.parentPort;
  let raton = null, activo = false, corriendo = false;
  try { raton = abrir(); } catch { raton = null; }
  const siguiente = () => new Promise((r) => setImmediate(r));
  const correr = async () => {
    if (corriendo) return;
    corriendo = true;
    let dx = 0, dy = 0, ultimo = 0;
    while (activo) {
      const falta = Math.max(1, Math.ceil(ultimo + RITMO_MS - performance.now()));
      const m = raton.leer(dx || dy ? Math.min(falta, RITMO_MS) : 8);
      dx += m.dx; dy += m.dy;
      if ((dx || dy) && performance.now() - ultimo >= RITMO_MS - 0.5) { puerto.postMessage({ dx, dy }); dx = dy = 0; ultimo = performance.now(); }
      await siguiente(); // aquí se atienden los mensajes de la app
    }
    corriendo = false;
  };
  puerto.on('message', ({ data }) => {
    const si = !!data.activo;
    if (!raton) return puerto.postMessage({ listo: false });
    if (si === activo) return;
    if (si) { activo = raton.encender(); if (activo) { raton.leer(0); correr(); } puerto.postMessage({ listo: activo }); } else { activo = false; raton.apagar(); }
  });
  puerto.postMessage({ listo: false });
}
