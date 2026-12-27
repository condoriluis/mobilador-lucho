'use strict';
// Ajustes de la app: valores por defecto, modos y saneado de todo lo que llega de la interfaz o del disco.

const ESQUEMA = {
  serial: { t: 'texto', max: 80, def: '' },
  tam: { t: 'lista', v: ['800', '1024', '1280', '1600', '1920', '0'], def: '1920' },
  // Sin 45: en una pantalla de 60 Hz obliga a saltarse cuadros de forma irregular y se ve a tirones. Quien lo tuviera pasa a 60.
  fps: { t: 'lista', v: ['30', '60', '90', '120', '0'], def: '0' },
  codec: { t: 'lista', v: ['h264', 'h265', 'av1'], def: 'h264' },
  bitrate: { t: 'entero', min: 2, max: 60, def: 18 },
  calidad: { t: 'entero', min: 3, max: 3, def: 3 }, // marca de los ajustes ya puestos al día (ver ponerAlDia)
  ajuste: { t: 'lista', v: ['letterbox', 'stretched'], def: 'letterbox' },
  ventana: { t: 'lista', v: ['normal', 'sinbordes', 'completa'], def: 'normal' },
  encima: { t: 'bool', def: false },
  espera: { t: 'lista', v: ['0', '20', '50'], def: '0' },
  gpu: { t: 'bool', def: true },
  pantallaOff: { t: 'bool', def: false }, // solo si se pide: con la pantalla apagada, muchos celulares entregan peor la imagen
  despierto: { t: 'bool', def: true },
  aviso: { t: 'entero', min: 38, max: 48, def: 42 },
  auto: { t: 'bool', def: true },
  audio: { t: 'bool', def: true },
  duplicar: { t: 'bool', def: false },
  acodec: { t: 'lista', v: ['opus', 'aac', 'flac', 'raw'], def: 'opus' },
  abitrate: { t: 'lista', v: ['64', '128', '192', '256'], def: '128' },
  aespera: { t: 'entero', min: 20, max: 200, def: 50 },
  control: { t: 'lista', v: ['app', 'propio', 'directo'], def: 'app' },
  mando: { t: 'bool', def: false },
  puntero: { t: 'entero', min: -7, max: 7, def: 0 }, // velocidad del cursor de Android con app de teclas; 0: la que tenga el celular
  grabar: { t: 'bool', def: false },
  envio: { t: 'lista', v: ['125', '250', '500', '1000'], def: '125' },
  color: { t: 'lista', v: ['cian', 'violeta', 'rojo', 'verde'], def: 'cian' },
  verTeclas: { t: 'bool', def: true },
  // Cómo sigue la mira al llegar al borde de la pantalla. Cada juego lo lleva mejor de una forma (ver web/juego.js).
  giro: { t: 'lista', v: ['pausa', 'dedos', 'seguido', 'continuo'], def: 'pausa' },
  // FPS, ping, temperatura y batería a la vista durante la partida.
  verDatos: { t: 'bool', def: true },
  perfil: { t: 'entero', min: 0, max: 499, def: 0 },
  // Ventana del juego con mapeo propio: tamaño (porcentaje de la pantalla) y centro. CENTRADA = aún no se ha movido.
  juegoPct: { t: 'entero', min: 30, max: 100, def: 60 },
  juegoX: { t: 'entero', min: -100000, max: 100000, def: -100000 },
  juegoY: { t: 'entero', min: -100000, max: 100000, def: -100000 },
  // Transparencia de las teclas dibujadas sobre el juego (100 = opacas).
  opacidad: { t: 'entero', min: 10, max: 100, def: 45 },
  // Mover y redimensionar la ventana del juego al instante (Windows). Si diera problemas, se puede apagar.
  ventanaViva: { t: 'bool', def: true },
  // Atajos durante la partida. «Volver al juego» funciona desde cualquier ventana, así que solo admite teclas
  // que no se usan para escribir.
  atajoTeclas: { t: 'tecla', def: 'F1' },
  atajoEditar: { t: 'tecla', def: 'F2' },
  atajoVolver: { t: 'global', def: 'F8' },
  atajoTerminar: { t: 'tecla', def: 'F10' },
  // Tecla con la que scrcpy suelta el mouse en el modo «App de teclas».
  modScrcpy: { t: 'lista', v: ['lalt,lsuper', 'lalt', 'lctrl', 'ralt', 'rctrl', 'rsuper'], def: 'lalt,lsuper' },
};
const ATAJOS = ['atajoTeclas', 'atajoEditar', 'atajoVolver', 'atajoTerminar'];
const GLOBAL = /^(F([1-9]|1[0-9]|2[0-4])|Insert|Home|End|PageUp|PageDown)$/;

// La imagen se estira hasta el tamaño de la ventana: con menos píxeles que ella se ve borrosa. Salvo «Menos calor», todos
// llegan con nitidez a una pantalla grande. Ninguno toca la pantalla del celular: eso lo decide cada quien. Los Mbps acompañan al tamaño: si faltan, la imagen se emborrona al moverse.
const MODOS = {
  frio: { tam: '1280', fps: '60', codec: 'h264', bitrate: 8, espera: '0', aespera: 50 },
  medio: { tam: '1920', fps: '0', codec: 'h264', bitrate: 18, espera: '0', aespera: 50 },
  rapido: { tam: '1600', fps: '0', codec: 'h264', bitrate: 16, espera: '0', aespera: 30 },
  maximo: { tam: '0', fps: '0', codec: 'h264', bitrate: 32, espera: '0', aespera: 50 },
};
/** Hasta la 0.3.13 los modos traían mucha menos resolución. Quien usara uno pasa al mismo modo, ya nítido. */
const MODOS_VIEJOS = { frio: ['1024', '60', 'h264', 4], medio: ['1280', '60', 'h264', 8], rapido: ['1024', '90', 'h264', 8], maximo: ['0', '120', 'h265', 20] };
const MODOS_2 = { medio: ['1920', '60', 'h264', 18], rapido: ['1600', '90', 'h264', 16], maximo: ['0', '60', 'h264', 32] };
function ponerAlDia(crudo) {
  if (!crudo || typeof crudo !== 'object' || crudo.calidad >= 3) return crudo;
  const cual = (modos) => Object.keys(modos).find((k) => modos[k].every((v, i) => crudo[['tam', 'fps', 'codec', 'bitrate'][i]] === v));
  const m = crudo.calidad ? cual(MODOS_2) : cual(MODOS_VIEJOS);
  // La pantalla del celular queda encendida y el giro vuelve al normal (el de QtScrcpy), una sola vez; el tope de 120 FPS pasa a no tener tope, como scrcpy de fábrica.
  return { ...crudo, ...(m ? MODOS[m] : crudo.fps === '120' ? { fps: '0' } : {}), giro: 'pausa', pantallaOff: false };
}

// Código de tecla como lo da el navegador (KeyW, Space, ShiftLeft) o un botón del mouse (Mouse0..Mouse4).
const TECLA = /^[A-Za-z0-9]{1,24}$/;
const TIPOS = ['toque', 'repetido', 'palanca', 'mira', 'libre', 'macro', 'deslizar', 'zoom'];

function perfilInicial() {
  const t = (nombre, tecla, x, y) => ({ tipo: 'toque', nombre, tecla, x, y });
  return {
    nombre: 'Disparos',
    cursor: 'AltLeft',
    teclas: [
      { tipo: 'palanca', nombre: 'Moverse', x: 15, y: 70, radio: 11, arriba: 'KeyW', abajo: 'KeyS', izquierda: 'KeyA', derecha: 'KeyD' },
      { tipo: 'mira', nombre: 'Apuntar', x: 64, y: 40, sx: 50, sy: 45 },
      t('Disparar', 'Mouse0', 82, 68), t('Mira', 'Mouse2', 93, 42), t('Saltar', 'Space', 94, 60),
      t('Agacharse', 'KeyC', 90, 86), t('Acostarse', 'KeyZ', 80, 89), t('Recargar', 'KeyR', 73, 80),
      t('Arma 1', 'Digit1', 43, 90), t('Arma 2', 'Digit2', 51, 90), t('Granada', 'KeyG', 61, 90),
      t('Botiquín', 'Digit4', 33, 90), t('Recoger', 'KeyF', 64, 58), t('Mochila', 'Tab', 6, 34),
      t('Correr', 'ShiftLeft', 15, 40),
    ],
  };
}

const num = (v, min, max, def) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : def);
const texto = (v, max, def) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').slice(0, max) : def);
const tecla = (v, def) => (typeof v === 'string' && TECLA.test(v) ? v : def);

function sanearTecla(k) {
  if (!k || typeof k !== 'object' || !TIPOS.includes(k.tipo)) return null;
  const r = { tipo: k.tipo, nombre: texto(k.nombre, 40, 'Botón') || 'Botón', x: num(k.x, 0, 100, 50), y: num(k.y, 0, 100, 50) };
  if (k.tipo === 'toque' || k.tipo === 'libre' || k.tipo === 'repetido') r.tecla = tecla(k.tecla, '');
  if (k.tipo === 'repetido') r.veces = Math.round(num(k.veces, 2, 20, 8)); // toques por segundo mientras se mantiene
  if (k.tipo === 'deslizar') { r.radio = num(k.radio, 5, 40, 14); for (const d of ['arriba', 'abajo', 'izquierda', 'derecha']) r[d] = tecla(k[d], ''); }
  if (k.tipo === 'zoom') { r.radio = num(k.radio, 5, 35, 14); r.acercar = tecla(k.acercar, ''); r.alejar = tecla(k.alejar, ''); }
  if (k.tipo === 'palanca') {
    r.radio = num(k.radio, 3, 30, 11);
    r.arriba = tecla(k.arriba, 'KeyW'); r.abajo = tecla(k.abajo, 'KeyS');
    r.izquierda = tecla(k.izquierda, 'KeyA'); r.derecha = tecla(k.derecha, 'KeyD');
  }
  if (k.tipo === 'mira') { r.sx = num(k.sx, 1, 200, 50); r.sy = num(k.sy, 1, 200, 45); r.invertir = k.invertir === true; r.arrastre = k.arrastre === true; }
  // Macro: una tecla que toca varios puntos, todos a la vez o uno tras otro.
  if (k.tipo === 'macro') {
    r.tecla = tecla(k.tecla, '');
    r.modo = k.modo === 'secuencia' ? 'secuencia' : 'juntos';
    r.pausa = Math.round(num(k.pausa, 20, 1000, 80));
    r.repetir = k.repetir === true;
    r.puntos = (Array.isArray(k.puntos) ? k.puntos : []).slice(0, 30).filter((p) => p && typeof p === 'object').map((p) => ({ x: num(p.x, 0, 100, 50), y: num(p.y, 0, 100, 50) }));
  }
  return r;
}

function sanearPerfiles(lista) {
  const r = (Array.isArray(lista) ? lista : []).slice(0, 500).map((p) => {
    if (!p || typeof p !== 'object') return null;
    return {
      nombre: texto(p.nombre, 40, 'Perfil') || 'Perfil',
      cursor: tecla(p.cursor, 'AltLeft'),
      teclas: (Array.isArray(p.teclas) ? p.teclas : []).slice(0, 2000).map(sanearTecla).filter(Boolean),
    };
  }).filter(Boolean);
  return r.length ? r : [perfilInicial()];
}

/** Devuelve unos ajustes completos y válidos a partir de cualquier cosa. */
function sanear(crudo, base) {
  const a = { ...(base || {}) };
  const c = crudo && typeof crudo === 'object' ? crudo : {};
  for (const [k, e] of Object.entries(ESQUEMA)) {
    const v = k in c ? c[k] : a[k];
    if (e.t === 'bool') a[k] = typeof v === 'boolean' ? v : e.def;
    else if (e.t === 'lista') a[k] = e.v.includes(v) ? v : e.def;
    else if (e.t === 'entero') a[k] = Math.round(num(v, e.min, e.max, e.def));
    else if (e.t === 'tecla') a[k] = tecla(v, e.def);
    else if (e.t === 'global') a[k] = typeof v === 'string' && GLOBAL.test(v) ? v : e.def;
    else a[k] = texto(v, e.max, e.def);
  }
  // Dos atajos no pueden compartir tecla: si chocan, se conservan los que había.
  if (new Set(ATAJOS.map((k) => a[k])).size < ATAJOS.length) for (const k of ATAJOS) a[k] = base && base[k] && new Set(ATAJOS.map((x) => base[x])).size === ATAJOS.length ? base[k] : ESQUEMA[k].def;
  a.perfiles = sanearPerfiles('perfiles' in c ? c.perfiles : a.perfiles);
  if (a.perfil >= a.perfiles.length) a.perfil = 0;
  // La tecla maestra (cursor o mira) es una sola para todo. Se puede cambiar aquí o desde el editor de cualquier perfil.
  const vale = (t) => typeof t === 'string' && TECLA.test(t) && t !== 'Mouse0' && t !== 'F11' && !ATAJOS.some((k) => a[k] === t);
  const antes = base && base.teclaMaestra;
  const cambiada = antes && 'perfiles' in c ? a.perfiles.map((p) => p.cursor).find((t) => t !== antes && vale(t)) : '';
  a.teclaMaestra = [c.teclaMaestra, cambiada, antes, a.perfiles[a.perfil].cursor, 'AltLeft', 'CapsLock'].find(vale);
  for (const p of a.perfiles) p.cursor = a.teclaMaestra;
  return a;
}

function modoActual(a) {
  return Object.keys(MODOS).find((m) => Object.keys(MODOS[m]).every((k) => MODOS[m][k] === a[k])) || '';
}

const CENTRADA = -100000;

module.exports = { sanear, ponerAlDia, MODOS, modoActual, perfilInicial, ESQUEMA, GLOBAL, CENTRADA };
