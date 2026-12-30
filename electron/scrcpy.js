'use strict';
// Traduce los ajustes a los argumentos de scrcpy y lee lo que scrcpy escribe.

/**
 * Argumentos de scrcpy para una partida. Con mapeo propio, `rect` (en píxeles) fija la ventana:
 * sin bordes y con ese tamaño, o a pantalla completa en el monitor de esa esquina si `rect.completa`.
 */
function argumentos(a, { serial, sdk = 0, grabarEn = '', rect = null, titulo = 'Mobilador USB' }) {
  const r = [`--serial=${serial}`, `--window-title=${titulo}`, '--print-fps', '--disable-screensaver', `--shortcut-mod=${a.modScrcpy}`,
    `--video-codec=${a.codec}`, `--video-bit-rate=${a.bitrate}M`];
  // Sin tope llegan los cuadros tal como los hace el juego. Con él, el celular descarta los que vienen «demasiado pronto».
  if (a.fps !== '0') r.push(`--max-fps=${a.fps}`);
  if (a.tam !== '0') r.push(`--max-size=${a.tam}`);
  if (a.espera !== '0') r.push(`--video-buffer=${a.espera}`);
  if (!a.gpu) r.push('--hwdec=disabled');
  if (rect) {
    r.push(`--window-x=${rect.x}`, `--window-y=${rect.y}`);
    // A pantalla completa scrcpy no cambia de tamaño al girar el celular; en ventana sí, y por eso se relanza.
    if (rect.completa) r.push('--fullscreen');
    else r.push('--window-borderless', `--window-width=${rect.width}`, `--window-height=${rect.height}`);
  } else {
    if (a.ajuste === 'stretched') r.push('--render-fit=stretched', '--no-window-aspect-ratio-lock');
    if (a.ventana === 'sinbordes') r.push('--window-borderless');
    if (a.ventana === 'completa') r.push('--fullscreen');
    if (a.encima) r.push('--always-on-top');
  }
  if (a.pantallaOff) r.push('--turn-screen-off');
  if (a.despierto) r.push('--stay-awake');
  if (!a.audio || (sdk && sdk < 30)) r.push('--no-audio');
  else {
    r.push(`--audio-codec=${a.acodec}`, `--audio-buffer=${a.aespera}`);
    if (a.acodec === 'opus' || a.acodec === 'aac') r.push(`--audio-bit-rate=${a.abitrate}K`);
    if (a.duplicar && sdk >= 33) r.push('--audio-dup');
  }
  if (a.control === 'app') r.push('--keyboard=uhid', '--mouse=uhid');
  // Con el mapeo propio, el teclado y el mouse los atiende la capa de Mobilador USB, no scrcpy.
  if (a.control === 'propio') r.push('--keyboard=disabled', '--mouse=disabled');
  if (a.mando) r.push('--gamepad=uhid');
  if (grabarEn) r.push(`--record=${grabarEn}`);
  return r;
}

/** FPS de una línea como «INFO: 59 fps». */
function leerFps(linea) {
  const m = /(\d+) fps/.exec(linea);
  return m ? Number(m[1]) : null;
}

/** Explica en español el error más común que haya en la salida de scrcpy. */
function explicar(salida) {
  // Solo cuentan las líneas de error o aviso: las informativas también nombran códecs y teclados.
  const graves = salida.split(/\r?\n/).filter((l) => /ERROR|WARN/.test(l)).join('\n');
  const s = (graves || salida).toLowerCase();
  if (s.includes('unauthorized')) return 'Acepta el permiso de depuración USB en la pantalla del celular.';
  if (s.includes('inject_events') || s.includes('injecting input events')) return 'Activa Depuración USB (ajustes de seguridad) en las opciones de desarrollador y reinicia el celular.';
  if (graves && s.includes('uhid')) return 'Este celular no admite el teclado y mouse físicos. Prueba con Mapeo propio.';
  if (s.includes('could not find any adb device') || s.includes('device not found')) return 'No se encontró el celular. Revisa el cable.';
  if (graves && (s.includes('encoder') || s.includes('codec'))) return 'El celular no admite ese códec o esa calidad. Prueba con H.264 y menos FPS.';
  if (s.includes('more than one device')) return 'Hay varios celulares conectados. Elige uno en Celulares.';
  const error = salida.split(/\r?\n/).filter((l) => l.startsWith('ERROR')).pop();
  return error ? `No se pudo iniciar: ${error.replace(/^ERROR:\s*/, '').slice(0, 160)}` : 'La conexión con el celular se cerró.';
}

/** Rectángulo del video dentro de una caja, conservando la proporción. */
function encajar(caja, ancho, alto) {
  if (!ancho || !alto) return { x: 0, y: 0, width: caja.width, height: caja.height };
  const e = Math.min(caja.width / ancho, caja.height / alto);
  const width = Math.round(ancho * e), height = Math.round(alto * e);
  return { x: Math.round((caja.width - width) / 2), y: Math.round((caja.height - height) / 2), width, height };
}

/** Mensaje de toque (32 bytes): el del control de scrcpy o, si es `fino`, el del receptor propio (ver receptor/src/lcz/Toques.java). */
function toque(accion, id, x, y, ancho, alto, fino = false) {
  const b = Buffer.alloc(32);
  const f = fino ? 256 : 1;
  b[0] = fino ? 3 : 2; b[1] = accion;
  b.writeBigUInt64BE(BigInt(id), 2);
  b.writeInt32BE(Math.round(x * f), 10); b.writeInt32BE(Math.round(y * f), 14);
  b.writeUInt16BE(ancho & 0xffff, 18); b.writeUInt16BE(alto & 0xffff, 20);
  b.writeUInt16BE(accion === 1 ? 0 : 0xffff, 22);
  if (fino) b.writeBigUInt64BE(BigInt(Math.round(performance.now() * 1000)), 24);
  return b;
}

/**
 * Línea para lanzar scrcpy con `cmd /d /s /c`, como hace su lanzador oficial sin consola: cmd queda oculto,
 * scrcpy hereda su consola sin ventana (así sus llamadas a adb no abren ventanas negras) y la ventana del juego
 * sí se muestra. Lanzarlo oculto directamente escondería también la ventana del juego.
 */
function lineaCmd(programa, args) {
  const piezas = [programa, ...args];
  if (piezas.some((t) => /["\r\n]/.test(t))) throw new Error('Hay una ruta o un valor con comillas.');
  return `"${piezas.map((t) => `"${t}"`).join(' ')}"`;
}

/** ¿Lleva el juego un rato por debajo de lo pedido? Una imagen quieta da pocos cuadros y no cuenta: por eso hay un mínimo. */
function fpsBajos(muestras, pedidos) {
  if (muestras.length < 8 || pedidos < 60) return false;
  const orden = [...muestras].sort((a, b) => a - b);
  return orden[1] >= 18 && orden[orden.length - 2] <= 42;
}
/** Quién frena, de lo más probable a lo menos, y qué se puede hacer. */
function explicarFps({ ahorro, calor, saltados, pantallaOff }) {
  if (ahorro) return 'Los FPS están bajos porque el celular tiene activado el ahorro de batería. Desactívalo para jugar.';
  if (calor >= 2) return 'Los FPS están bajos porque el celular está caliente y Android lo está frenando. Déjalo enfriar, quítale la funda y usa Menos calor.';
  if (saltados > 5) return 'Los FPS están bajos porque la PC no llega a dibujar todo el video. Baja la resolución en Video o cierra otros programas.';
  return `El celular solo está entregando unos 30 FPS. Revisa los FPS dentro del propio juego (en Free Fire: Ajustes, Pantalla, FPS altos)${pantallaOff ? '; si ya están altos, prueba a jugar con la pantalla del celular encendida, en Rendimiento: algunos celulares frenan con la pantalla apagada' : ''}.`;
}

module.exports = { argumentos, leerFps, fpsBajos, explicarFps, explicar, encajar, toque, lineaCmd };
