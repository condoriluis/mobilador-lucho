'use strict';
// Capa del juego con mapeo propio. Tiene dos estados:
//  - jugando: convierte teclado y mouse en toques sobre la pantalla del celular;
//  - editando: las teclas se arrastran y se configuran encima del juego, en vivo.
// Cada botón usa sus propios «dedos» (identificadores), así se pueden pulsar varios a la vez.
{
const video = document.getElementById('video'), guia = document.getElementById('guia');
const panel = document.getElementById('panel'), marco = document.getElementById('marco');
const lateral = document.getElementById('lateral'), paleta = document.getElementById('paleta'), flotante = document.getElementById('flotante');
const columna = document.getElementById('columna'), cuadroNombre = document.getElementById('nombre-perfil');
let altoMarco = 0, ancho = 0, altoJuego = 0, fuera = false; // `ancho`: lo que ocupan la columna y el panel a la derecha del juego
paleta.innerHTML = htmlPaleta('data-t');
const ABAJO = 0, ARRIBA = 1, MOVER = 2;
const DEDO_CURSOR = 999999, DEDOS_POR_BOTON = 40, TOQUE_MS = 35;
let atajos = { teclas: 'F1', editar: 'F2', volver: 'F8', terminar: 'F10' };
let ultimo = null, perfil = null, tamano = null, caja = { x: 0, y: 0, width: 1, height: 1 };
let enPausa = false, vertical = false;
// porTecla: código → lo que hace. Una misma tecla puede mover varios controles a la vez.
let porTecla = new Map(), botones = [], palancas = [], mira = null, apuntando = false, miraPendiente = false, cursorAbajo = false, relojGuia = 0;
let editando = false, borrador = null, original = null, indiceBorrador = 0;
const pulsadas = new Set(); // en el orden en que se pulsaron

// Con el motor nativo (carpeta motor/) las teclas y la cámara no pasan por aquí: esta capa solo dibuja, y manda el cursor.
let conMotor = false, porVentana = false;
const tocar = (accion, id, x, y) => { if (!conMotor || id === DEDO_CURSOR) window.api.toque(accion, id, x / 100, y / 100); };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function decir(texto, ms = 4500) { guia.textContent = texto; clearTimeout(relojGuia); if (ms) relojGuia = setTimeout(() => { guia.textContent = ''; }, ms); }

function encajar() {
  // El video ocupa la ventana menos la barra de título, igual que la ventana de scrcpy que hay debajo.
  const W = window.innerWidth - ancho, H = altoJuego || window.innerHeight - altoMarco;
  const e = tamano ? Math.min(W / tamano.ancho, H / tamano.alto) : 1;
  const width = tamano ? tamano.ancho * e : W, height = tamano ? tamano.alto * e : H;
  caja = { x: (W - width) / 2, y: altoMarco + (H - height) / 2, width, height };
  Object.assign(video.style, { left: `${caja.x}px`, top: `${caja.y}px`, width: `${width}px`, height: `${height}px` });
  // El negro que rodea al video se queda dentro del marco del juego: la columna y el panel flotan aparte.
  const y = caja.y - altoMarco;
  video.style.setProperty('--negro', `inset(${[y, W - caja.x - width, H - y - height, caja.x].map((n) => `${-n - 1}px`).join(' ')})`);
}

function soltarTodo() {
  for (const lista of porTecla.values()) for (const a of lista) a.pulsado = false;
  for (const b of botones) soltarBoton(b);
  for (const p of palancas) soltarPalanca(p);
  soltarMira(); pendX = 0; pendY = 0; maestraDesde = 0; quiereMira = false;
  if (cursorAbajo) { cursorAbajo = false; document.body.classList.remove('tocando'); tocar(ARRIBA, DEDO_CURSOR, 50, 50); }
  pulsadas.clear();
}

/** Prepara el juego con un perfil: crea las fichas y los botones que escuchan cada tecla. */
function montar(dato) {
  ultimo = { ...dato, editar: false }; conMotor = !!dato.motor;
  document.documentElement.dataset.color = dato.color || 'cian';
  tamano = dato.tamano; atajos = dato.atajos || atajos;
  altoMarco = dato.marco || 0; ancho = dato.lado || 0; altoJuego = dato.alto || 0; fuera = !!dato.panelFuera;
  document.body.classList.toggle('acoplado', fuera); columna.hidden = !altoMarco;
  document.body.style.setProperty('--lado-derecho', `${ancho}px`);
  marco.hidden = !altoMarco;
  document.body.classList.toggle('conMarco', !!altoMarco);
  document.body.style.setProperty('--marco', `${altoMarco}px`);
  document.body.style.setProperty('--teclas', String((dato.opacidad ?? 45) / 100));
  flotante.hidden = !!altoMarco || editando;
  encajar();
  if (editando) return; // el giro del celular no interrumpe la edición
  soltarTodo(); quiereMira = apuntando; // cambiar un ajuste no saca de la mira
  perfil = dato.perfil;
  // Con el celular en vertical no hay juego que controlar: ni teclas dibujadas ni mapeo, solo el clic como dedo.
  vertical = !!tamano && tamano.alto > tamano.ancho;
  verTeclas(!!dato.verTeclas);
  video.textContent = ''; porTecla = new Map(); botones = []; palancas = []; mira = null;
  (vertical ? [] : perfil.teclas).forEach((k, i) => {
    const ficha = document.createElement('div');
    ficha.className = `ficha ${k.tipo}`;
    Object.assign(ficha.style, { left: `${k.x}%`, top: `${k.y}%` });
    const b = { ...k, id: (i + 1) * DEDOS_POR_BOTON, ficha, pulsado: false };
    if (LADOS[k.tipo]) ficha.style.height = `${k.radio * 2}%`;
    ficha.innerHTML = htmlFicha(k, { cursor: perfil.cursor });
    const al = (codigo, hacer) => { if (!codigo) return; if (!porTecla.has(codigo)) porTecla.set(codigo, []); porTecla.get(codigo).push({ b, hacer, pulsado: false }); };
    if (conTecla(k)) { if (!k.tecla) return; al(k.tecla, k.tipo === 'repetido' ? (abajo) => repetir(b, abajo) : (abajo) => pulsar(b, abajo)); }
    if (k.tipo === 'deslizar') for (const [lado, dx, dy] of [['arriba', 0, -1], ['abajo', 0, 1], ['izquierda', -1, 0], ['derecha', 1, 0]]) al(k[lado], (abajo) => { if (abajo) deslizar(b, dx, dy); });
    if (k.tipo === 'zoom') { al(k.acercar, (abajo) => { if (abajo) pellizcar(b, true); }); al(k.alejar, (abajo) => { if (abajo) pellizcar(b, false); }); }
    if (k.tipo === 'palanca') palancas.push(Object.assign(b, { activa: false, lista: false, turno: 0, px: k.x, py: k.y })); else if (k.tipo !== 'mira') botones.push(Object.assign(b, { dedos: new Map(), vez: 0 }));
    if (k.tipo === 'mira') { if (mira) return; ficha.hidden = true; mira = Object.assign(b, { activa: false, px: k.x, py: k.y }); }
    video.append(ficha);
  });
  if (document.pointerLockElement && !mira) document.exitPointerLock();
  // Como en otros emuladores, se empieza con el cursor libre para moverse por los menús; la mira se activa con su tecla.
  decir(vertical ? (dato.editar ? 'Abre tu juego para editar las teclas' : 'Abre tu juego') : mira ? `${nombreTecla(perfil.cursor)}: mira. ${nombreTecla(atajos.editar)}: editar teclas.` : `${nombreTecla(atajos.editar)}: editar teclas.`, 6000);
  if (dato.editar && !vertical) editar(); // pedido desde el panel
}

// ---------- palanca de movimiento ----------
// El dedo se apoya en el centro y espera ahí un cuadro del juego antes de salir. Si apoyarlo y llevarlo al borde caen en
// el mismo cuadro, el juego toma el borde como centro y el personaje no se mueve. Por eso la espera depende de los FPS.
// Al soltar, el dedo vuelve al centro (el personaje se detiene) y se levanta un poco después: si se pulsa otra dirección
// enseguida, sale desde ahí sin tener que apoyarse de nuevo.
const RAMPA = [0.6, 1], RAMPA_MS = 8, SALIDA_MS = 90;
let fpsJuego = 60;
/** Lo que dura un cuadro del juego, con un poco de margen. */
const cuadroMs = () => Math.min(40, Math.max(18, 1150 / fpsJuego));
async function arrancarPalanca(p) {
  const turno = ++p.turno; // si se suelta y se vuelve a pulsar enseguida, el arranque anterior se abandona
  tocar(ABAJO, p.id, p.x, p.y);
  await esperar(cuadroMs());
  for (const f of RAMPA) {
    if (!p.activa || p.turno !== turno) return;
    p.px = p.x + (p.ox - p.x) * f; p.py = p.y + (p.oy - p.y) * f;
    tocar(MOVER, p.id, p.px, p.py);
    if (f < 1) await esperar(RAMPA_MS);
  }
  p.lista = true;
}
function irPalanca(p, x, y) {
  p.ox = x; p.oy = y;
  if (p.lista) { p.px = x; p.py = y; tocar(MOVER, p.id, x, y); } // si aún está arrancando, ya va hacia el sitio nuevo
}
/** Levanta el dedo ya. */
function soltarPalanca(p) {
  clearTimeout(p.salida); p.salida = 0;
  if (!p.activa) return;
  p.activa = false; p.lista = false;
  tocar(ARRIBA, p.id, p.px, p.py);
  p.ficha.classList.remove('pulsada');
}
/** De dos direcciones contrarias manda la última pulsada: con W apoyada, la S retrocede al momento en vez de quedarse quieto. */
function gana(una, otra) {
  const a = pulsadas.has(una), b = pulsadas.has(otra);
  if (a !== b) return a ? 1 : -1;
  if (!a) return 0;
  for (const t of [...pulsadas].reverse()) { if (t === una) return 1; if (t === otra) return -1; }
  return 0;
}
function moverPalancas() {
  for (const p of palancas) {
    const dx = gana(p.derecha, p.izquierda), dy = gana(p.abajo, p.arriba);
    if (!dx && !dy) {
      if (!p.activa || p.salida) continue;
      irPalanca(p, p.x, p.y);
      p.salida = setTimeout(() => soltarPalanca(p), SALIDA_MS);
      p.ficha.classList.remove('pulsada');
      continue;
    }
    clearTimeout(p.salida); p.salida = 0;
    const largo = Math.hypot(dx, dy);
    const proporcion = caja.height / caja.width; // el radio se mide sobre el alto del video
    const x = p.x + (dx / largo) * p.radio * proporcion, y = p.y + (dy / largo) * p.radio;
    if (p.ox === x && p.oy === y && p.activa) continue; // nada cambió: no se repite el envío
    p.ficha.classList.add('pulsada');
    if (p.activa) { irPalanca(p, x, y); continue; }
    p.activa = true; p.lista = false; p.px = p.x; p.py = p.y; p.ox = x; p.oy = y;
    arrancarPalanca(p);
  }
}

// ---------- botones y macros ----------
const puntosDe = (b) => (b.tipo === 'macro' ? [{ x: b.x, y: b.y }, ...b.puntos] : [{ x: b.x, y: b.y }]);

/** Macro «uno tras otro»: toca cada punto en orden. Una vez empezada, la vuelta se completa aunque sueltes la tecla. */
async function secuencia(b) {
  b.corriendo = true; b.viva = true;
  do {
    for (const [n, p] of puntosDe(b).entries()) {
      if (!b.viva) break;
      tocar(ABAJO, b.id + n, p.x, p.y);
      await esperar(TOQUE_MS);
      tocar(ARRIBA, b.id + n, p.x, p.y);
      await esperar(b.pausa);
    }
  } while (b.viva && b.repetir && b.pulsado);
  b.corriendo = false;
  b.ficha.classList.remove('pulsada');
}

function boton(codigo, abajo) {
  for (const a of porTecla.get(codigo) || []) if (a.pulsado !== abajo) { a.pulsado = abajo; a.hacer(abajo); }
}
// Gestos: cada uno recuerda qué dedos tiene apoyados y dónde, para poder cortarlo en cualquier momento.
const poner = (b, n, x, y) => { tocar(b.dedos.has(n) ? MOVER : ABAJO, b.id + n, x, y); b.dedos.set(n, [x, y]); };
const quitarDedo = (b, n) => { const d = b.dedos.get(n); if (d) { b.dedos.delete(n); tocar(ARRIBA, b.id + n, d[0], d[1]); } };
/** Ejecuta un gesto si el control no tiene otro en marcha. `sigue()` dice si aún no lo han cortado. */
async function gesto(b, hacer) {
  if (b.corriendo) return;
  const vez = ++b.vez, sigue = () => b.vez === vez;
  b.corriendo = true; b.ficha.classList.add('pulsada');
  await hacer(sigue);
  if (!sigue()) return;
  for (const n of [...b.dedos.keys()]) quitarDedo(b, n);
  b.corriendo = false; b.ficha.classList.remove('pulsada');
}
/** Toca una y otra vez mientras se mantiene la tecla. */
function repetir(b, abajo) {
  b.pulsado = abajo;
  if (abajo) gesto(b, async (sigue) => {
    do {
      poner(b, 0, b.x, b.y);
      await esperar(Math.min(30, 500 / b.veces));
      if (!sigue()) return;
      quitarDedo(b, 0);
      await esperar(Math.max(15, 1000 / b.veces - 30));
    } while (sigue() && b.pulsado);
  });
}
const PASOS_GESTO = 6, GESTO_MS = 12;
function deslizar(b, dx, dy) {
  const prop = caja.height / caja.width;
  gesto(b, async (sigue) => {
    poner(b, 0, b.x, b.y);
    await esperar(cuadroMs());
    for (let i = 1; i <= PASOS_GESTO && sigue(); i++) { poner(b, 0, b.x + (dx * b.radio * prop * i) / PASOS_GESTO, b.y + (dy * b.radio * i) / PASOS_GESTO); await esperar(GESTO_MS); }
  });
}
/** Dos dedos que se separan (acercar) o se juntan (alejar). */
function pellizcar(b, acercar) {
  const prop = caja.height / caja.width, cerca = Math.min(4, b.radio / 2);
  const pon = (r) => { poner(b, 0, b.x - r * prop, b.y); poner(b, 1, b.x + r * prop, b.y); };
  gesto(b, async (sigue) => {
    pon(acercar ? cerca : b.radio);
    await esperar(cuadroMs());
    for (let i = 1; i <= PASOS_GESTO && sigue(); i++) { const f = i / PASOS_GESTO; pon(cerca + (b.radio - cerca) * (acercar ? f : 1 - f)); await esperar(GESTO_MS); }
  });
}
function pulsar(b, abajo) {
  if (b.pulsado === abajo) return;
  b.pulsado = abajo;
  if (b.tipo === 'macro' && b.modo === 'secuencia') {
    if (abajo && !b.corriendo) { b.ficha.classList.add('pulsada'); secuencia(b); }
    return;
  }
  if (abajo) { b.fx = b.x; b.fy = b.y; }
  puntosDe(b).forEach((p, n) => tocar(abajo ? ABAJO : ARRIBA, b.id + n, n ? p.x : b.fx, n ? p.y : b.fy));
  b.ficha.classList.toggle('pulsada', abajo);
}
function soltarBoton(b) {
  if (b.corriendo && b.tipo !== 'macro') { b.vez++; b.corriendo = false; b.pulsado = false; for (const n of [...b.dedos.keys()]) quitarDedo(b, n); b.ficha.classList.remove('pulsada'); return; }
  b.viva = false; // corta una secuencia en marcha tras el toque actual
  if (!b.pulsado || b.tipo === 'repetido') { b.pulsado = false; return; }
  b.pulsado = false;
  if (!(b.tipo === 'macro' && b.modo === 'secuencia')) puntosDe(b).forEach((p, n) => tocar(ARRIBA, b.id + n, n ? p.x : b.fx, n ? p.y : b.fy));
  b.ficha.classList.remove('pulsada');
}

// ---------- mira con el mouse ----------
// La mira es un dedo que se arrastra con el mouse. Al llegar al borde de la pantalla hay que apoyarlo de nuevo en su sitio:
// lo levanta, deja pasar un cuadro del juego y lo apoya, como hace QtScrcpy.
// scrcpy da al dedo nuevo el número del que se acaba de levantar: sin un cuadro de por medio, un juego puede no ver el cambio.
// Lo que se mueva el mouse mientras tanto se guarda y se aplica después. Con el mouse quieto un rato, el dedo se levanta.
const MIRA_MS = 4, MIRA_REPOSO_MS = 500;
// Cuántas cuentas del mouse recorren la pantalla con la sensibilidad al 50 %. Fijo: la mira va igual en ventana y a pantalla completa.
const MIRA_CUENTAS = 1000;
let pendX = 0, pendY = 0, ultimoEnvio = 0, relojCuadro = 0, cambioDedo = 0;
const dedoMira = () => mira.id + (mira.otro ? 1 : 0);
function empezarMira() {
  if (!mira || mira.activa) return;
  mira.activa = true; mira.otro = !mira.otro;
  mira.px = mira.x; mira.py = mira.y;
  tocar(ABAJO, dedoMira(), mira.px, mira.py);
}
function soltarMira() {
  clearTimeout(cambioDedo); cambioDedo = 0;
  if (mira && mira.activa) { mira.activa = false; tocar(ARRIBA, dedoMira(), mira.px, mira.py); }
}
function cambiarDedo() {
  medir.bordes++;
  soltarMira();
  cambioDedo = setTimeout(() => {
    cambioDedo = 0;
    if (apuntando && !enPausa) { empezarMira(); enviarMira(); }
  }, cuadroMs());
}
/** Qué parte de un avance `d` desde `v` cabe entre `a` y `b`, de 0 a 1. */
const cabe = (v, d, a, b) => Math.max(0, d > 0 && v + d > b ? (b - v) / d : d < 0 && v + d < a ? (a - v) / d : 1);
function enviarMira() {
  if (!mira || !apuntando || enPausa || (!pendX && !pendY)) return;
  const paso = (x, y) => [(x / MIRA_CUENTAS) * 100 * (mira.sx / 50), (y / MIRA_CUENTAS) * (caja.width / caja.height) * 100 * (mira.sy / 50) * (mira.invertir ? -1 : 1)];
  // Mirar libre: mientras se mantiene su tecla, el mouse mueve ese dedo y la mira se queda donde está.
  const tiro = botones.find((b) => b.pulsado && b.tipo === 'libre');
  if (tiro) {
    const [dx, dy] = paso(pendX, pendY);
    pendX = 0; pendY = 0; ultimoEnvio = performance.now();
    tiro.fx = Math.min(98, Math.max(2, tiro.fx + dx)); tiro.fy = Math.min(96, Math.max(4, tiro.fy + dy));
    return tocar(MOVER, tiro.id, tiro.fx, tiro.fy);
  }
  if (cambioDedo) return;
  ultimoEnvio = performance.now(); medir.envios++;
  for (let vuelta = 0; vuelta < 4 && (pendX || pendY); vuelta++) {
    empezarMira();
    const [dx, dy] = paso(pendX, pendY), f = Math.min(cabe(mira.px, dx, 3, 97), cabe(mira.py, dy, 5, 95));
    mira.px = Math.min(97, Math.max(3, mira.px + dx * f)); mira.py = Math.min(95, Math.max(5, mira.py + dy * f));
    if (f > 0) tocar(MOVER, dedoMira(), mira.px, mira.py);
    if (f >= 1) { pendX = 0; pendY = 0; return; }
    pendX *= 1 - f; pendY *= 1 - f;
    cambiarDedo();
    if (cambioDedo) return; // lo que falta sale al apoyarse el dedo nuevo
  }
}
/** Suma el movimiento del mouse y lo envía, como mucho, cada pocos milisegundos. */
function moverMira(dx, dy) {
  if (!mira || !apuntando || enPausa) return;
  pendX += dx; pendY += dy;
  if (performance.now() - ultimoEnvio >= MIRA_MS) enviarMira();
}
/** Cada cuadro se envía lo que haya quedado sin salir, para que el final de cada giro no se pierda. */
function cuadroMira() {
  enviarMira();
  // Disparando no se levanta el dedo: podría cortar la ráfaga.
  if (mira && mira.activa && performance.now() - ultimoEnvio > MIRA_REPOSO_MS && !botones.some((b) => b.pulsado)) soltarMira();
  relojCuadro = apuntando ? requestAnimationFrame(cuadroMira) : 0;
}

// ---------- medidas ----------
// Números de la partida para saber qué falla (se copian desde Jugar, con Copiar diagnóstico).
const medir = { avisos: 0, envios: 0, bordes: 0, reserva: 0, directoX: 0, ventanaX: 0, huecos: [], antes: 0 };
function anotarAviso(dx) {
  const t = performance.now(), h = t - medir.antes;
  medir.avisos++; medir.directoX += Math.abs(dx);
  if (h < 100) { if (medir.huecos.length >= 4000) medir.huecos.shift(); medir.huecos.push(h); } // más de 100 ms es que el mouse estaba quieto
  medir.antes = t;
}
setInterval(() => {
  if (!medir.envios || !mira) return;
  const h = [...medir.huecos].sort((a, b) => a - b), q = (f) => (h.length ? h[Math.min(h.length - 1, Math.floor(h.length * f))].toFixed(1) : '-');
  window.api.pedir('medidas', { fuente: directo ? 'directo' : 'ventana', avisos: medir.avisos, mitad: q(0.5), p95: q(0.95), peor: q(1), reserva: medir.reserva, directoX: Math.round(medir.directoX), ventanaX: Math.round(medir.ventanaX), envios: medir.envios, bordes: medir.bordes, sx: mira.sx, sy: mira.sy, x: mira.x, y: mira.y });
}, 2000);

// ---------- datos a la vista ----------
const cajaDatos = document.getElementById('datos');
const ultimosFps = [];
function pintarDatos({ ver, fps, ping, temp, bateria }) {
  if (fps) { ultimosFps.push(fps); if (ultimosFps.length > 5) ultimosFps.shift(); fpsJuego = Math.max(...ultimosFps); }
  cajaDatos.hidden = !ver;
  if (!ver) return;
  const poner = (cual, texto, alerta) => { const e = cajaDatos.querySelector(`[data-d=${cual}]`); if (e.textContent !== texto) e.textContent = texto; e.classList.toggle('alerta', !!alerta); };
  poner('fps', fps === null ? 'FPS …' : `FPS ${fps}`, fps !== null && fps < 40);
  poner('ping', ping === null ? 'Ping …' : `Ping ${ping} ms`, ping > 120);
  poner('temp', temp === null ? '' : `${Math.round(temp)} °C`, temp >= 42);
  poner('bateria', bateria === null ? '' : `Batería ${bateria} %`, bateria !== null && bateria <= 15);
}

// ---------- edición en vivo ----------
/** El panel va fuera del juego si hay sitio en la pantalla; si no, encima, y se puede cambiar de lado. */
function acomodarPanel() {
  const pista = document.getElementById('pista');
  pista.textContent = editor.aviso || (editor.escucha ? 'Pulsa la tecla' : editor.sel < 0 ? 'Arrastra uno, o haz doble clic' : '');
  pista.classList.toggle('alerta', !!editor.aviso);
  // Los que tienen ajustes los muestran en lugar de la lista; un clic en un sitio vacío, o la flecha, vuelve a ella.
  const k = borrador && borrador.teclas[editor.sel], ajustes = !!k && (editor.verAjustes === 'todo' || (editor.verAjustes && !['toque', 'libre'].includes(k.tipo)));
  lateral.classList.toggle('ajustes', ajustes);
  document.getElementById('titulo-panel').textContent = ajustes ? CONTROLES.find((c) => c[0] === k.tipo)[1] : 'Editor de controles';
  lateral.classList.toggle('arrastrando', !!editor.arrastre && !fuera);
}
const editor = new EditorTeclas({ alPintar: acomodarPanel, cual: () => indiceBorrador, leer: () => borrador, escribir: (nuevo) => { borrador = nuevo; editor.pintar(); },
  reservadas: () => ({ F11: 'Pantalla completa', [atajos.teclas]: 'Mostrar las teclas', [atajos.editar]: 'Editar las teclas', [atajos.volver]: 'Volver al juego', [atajos.terminar]: 'Terminar' }) });

function editar() {
  if (editando || !perfil) return;
  if (vertical) return decir('Abre primero el juego', 3000);
  if (document.pointerLockElement) document.exitPointerLock();
  soltarTodo();
  editando = true;
  borrador = structuredClone(perfil); indiceBorrador = ultimo.indice; // se guardará en este perfil, aunque el panel elija otro
  original = structuredClone(perfil); pintarPerfiles(ultimo.perfiles || [perfil.nombre]);
  document.body.classList.add('editando'); columna.querySelector('[data-l=editar]').setAttribute('aria-pressed', true);
  lateral.hidden = false; flotante.hidden = true;
  window.api.pedir('editor', true);
  Object.assign(editor, { sel: -1, escucha: '', nuevo: -1, aviso: '' });
  editor.montar(video, panel);
}
async function dejarDeEditar(guardar) {
  if (!editando) return;
  // Un nombre o un valor a medio escribir se da por terminado antes de guardar.
  if (guardar && document.activeElement && panel.contains(document.activeElement)) document.activeElement.blur();
  const nuevo = borrador;
  editando = false; borrador = null; editor.escucha = '';
  document.body.classList.remove('editando'); columna.querySelector('[data-l=editar]').removeAttribute('aria-pressed'); renombrar(false);
  lateral.hidden = true; panel.textContent = '';
  window.api.pedir('editor', false);
  // Se vuelve a jugar con lo nuevo al instante; el programa lo guarda y devuelve el perfil ya revisado.
  montar(guardar ? { ...ultimo, perfil: nuevo } : ultimo);
  if (guardar) {
    const r = await window.api.pedir('guardarPerfil', { indice: indiceBorrador, perfil: nuevo });
    decir(r && r.error ? `No se pudo guardar: ${r.error}` : 'Guardado', 2500);
  }
}
marco.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-m]');
  if (!b) return;
  if (b.dataset.m === 'cerrar') window.api.pedir('terminar'); else window.api.pedir('ventanaJuego', b.dataset.m);
});
flotante.addEventListener('click', () => editar());
/** Muestra u oculta las teclas mientras se juega (F1 o el ojo de la columna). */
function verTeclas(si) { document.body.classList.toggle('ocultas', !si); columna.querySelector('[data-l=ver]').setAttribute('aria-pressed', si); }
columna.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-l]');
  if (!b) return;
  b.blur(); // para que una tecla del juego no lo vuelva a pulsar
  const que = b.dataset.l;
  if (que === 'editar') return editando ? dejarDeEditar(true) : editar();
  if (que === 'ver') return verTeclas(document.body.classList.contains('ocultas'));
  if (['completa', 'mas', 'menos'].includes(que)) return window.api.pedir('ventanaJuego', que);
  if (que === 'terminar') return window.api.pedir(que);
  window.api.pedir('tecla', que);
});

// Paleta: cada control se arrastra hasta su sitio en el juego (o se pulsa, y aparece en el centro).
let arrastre = null;
function soltarControl(tipo, x, y) {
  editor.anadir(tipo, x, y, true);
}
paleta.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('button[data-t]');
  if (!b) return;
  arrastre = { tipo: b.dataset.t, x0: e.clientX, y0: e.clientY, fantasma: null, muestra: b.querySelector('svg') };
  b.setPointerCapture(e.pointerId);
});
paleta.addEventListener('pointermove', (e) => {
  if (!arrastre) return;
  if (!arrastre.fantasma) {
    if (Math.hypot(e.clientX - arrastre.x0, e.clientY - arrastre.y0) < 6) return;
    arrastre.fantasma = document.createElement('div');
    arrastre.fantasma.id = 'fantasma';
    arrastre.fantasma.append(arrastre.muestra.cloneNode(true));
    document.body.append(arrastre.fantasma);
  }
  Object.assign(arrastre.fantasma.style, { left: `${e.clientX}px`, top: `${e.clientY}px`, transform: 'translate(-50%, -50%)' });
});
const finArrastre = (e) => {
  const a = arrastre;
  if (!a) return;
  arrastre = null;
  if (!a.fantasma) return e.type === 'pointerup' ? soltarControl(a.tipo, 50, 50) : undefined;
  a.fantasma.remove();
  const x = ((e.clientX - caja.x) / caja.width) * 100, y = ((e.clientY - caja.y) / caja.height) * 100;
  // Solo cuenta si se suelta sobre el juego y no sobre la propia columna de edición.
  if (e.type === 'pointerup' && x >= 0 && x <= 100 && y >= 0 && y <= 100 && !document.elementFromPoint(e.clientX, e.clientY)?.closest('#lateral, #marco, #columna')) soltarControl(a.tipo, x, y);
};
paleta.addEventListener('pointerup', finArrastre);
paleta.addEventListener('pointercancel', finArrastre);

const listaPerfiles = document.getElementById('perfiles');
function pintarPerfiles(nombres) {
  listaPerfiles.replaceChildren(...nombres.map((n, i) => { const o = document.createElement('option'); o.value = i; o.textContent = n; o.selected = i === indiceBorrador; return o; }));
  lateral.querySelector('[data-b=eliminar]').disabled = nombres.length < 2;
}
/** Pasa a otro perfil sin salir del editor. Lo que llevabas en este se guarda antes. */
async function cambiarPerfil(cual) {
  if (cual !== 'quitar') await window.api.pedir('guardarPerfil', { indice: indiceBorrador, perfil: borrador });
  const r = await window.api.pedir('perfilVivo', cual);
  if (!editando || !r || r.error) return;
  borrador = structuredClone(r.dato.perfil); indiceBorrador = r.dato.indice; original = structuredClone(borrador);
  Object.assign(editor, { sel: -1, escucha: '', nuevo: -1, aviso: '' });
  pintarPerfiles(r.dato.perfiles); editor.pintar();
}
const botonB = (que) => lateral.querySelector(`[data-b=${que}]`);
function renombrar(si) {
  if (!si && !cuadroNombre.hidden && borrador && cuadroNombre.value.trim()) { borrador.nombre = cuadroNombre.value.trim(); listaPerfiles.selectedOptions[0].textContent = borrador.nombre; }
  cuadroNombre.hidden = !si; listaPerfiles.hidden = si;
  if (si) { cuadroNombre.value = borrador.nombre; cuadroNombre.focus(); cuadroNombre.select(); }
}
cuadroNombre.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') renombrar(false); });
cuadroNombre.addEventListener('blur', () => renombrar(false));
/** Importar o exportar sin salir del editor. Lo que llevas se guarda antes, y se exporta tal como se ve. */
async function archivo(orden) {
  await cambiarPerfil(indiceBorrador);
  const r = await window.api.pedir(orden);
  if (!editando) return;
  if (r && r.error) { editor.aviso = r.error; return editor.pintar(); }
  if (orden === 'importar' && r && r.dato) await cambiarAlActual();
}
async function cambiarAlActual() { const r = await window.api.pedir('perfilVivo', 'actual'); if (r && r.dato) { indiceBorrador = r.dato.indice; borrador = r.dato.perfil; await cambiarPerfil(indiceBorrador); } }
// Eliminar pide un segundo clic: no se puede deshacer.
let seguro = 0;
function eliminar() {
  const b = botonB('eliminar');
  if (!seguro) { b.textContent = 'Pulsa otra vez para eliminar'; seguro = setTimeout(() => { seguro = 0; b.textContent = 'Eliminar'; }, 2500); return; }
  clearTimeout(seguro); seguro = 0; b.textContent = 'Eliminar';
  cambiarPerfil(indiceBorrador).then(() => cambiarPerfil('quitar'));
}
listaPerfiles.addEventListener('change', () => cambiarPerfil(Number(listaPerfiles.value)));
lateral.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-b]');
  if (!b) return;
  const orden = b.dataset.b;
  if (orden === 'nuevo') cambiarPerfil('nuevo');
  if (orden === 'renombrar') renombrar(true);
  if (orden === 'importar' || orden === 'exportar') archivo(orden);
  if (orden === 'eliminar') eliminar();
  if (orden === 'deshacer') editor.deshacer();
  if (orden === 'reiniciar') { editor.cambiar(() => {}); borrador = structuredClone(original); Object.assign(editor, { sel: -1, escucha: '', nuevo: -1, aviso: '' }); editor.pintar(); }
  if (orden === 'lista') { editor.escucha = ''; editor.sel = -1; editor.pintar(); }
  if (orden === 'lado') lateral.classList.toggle('izquierda');
  if (orden === 'guardar') dejarDeEditar(true);
  if (orden === 'cancelar') dejarDeEditar(false);
});

// ---------- teclado y mouse ----------
// Con el mouse capturado, Esc no llega a la página: Chromium la usa para soltarlo. Si el perfil la tiene asignada, el
// programa la toma antes, como atajo del sistema, y la devuelve aquí como un toque. Solo dura mientras se apunta.
let escPedida = false;
function escGlobal(si) { if (escPedida !== si) { escPedida = si; window.api.pedir('escGlobal', si); } }
/** Captura el mouse para apuntar. Si el sistema pide antes un clic, se captura con el siguiente. */
function activarMira() {
  miraPendiente = false;
  const fallo = () => {
    cambiando = 0;
    if (!quiereMira) return;
    // Recién soltado, el sistema puede negarse un momento: se insiste antes de pedir ayuda.
    // El sistema solo captura el mouse tras un gesto reciente, y Alt no cuenta como tal: el programa puede darlo por hecho.
    if (intentosMira === 0) { intentosMira = 1; window.api.pedir('gesto'); return; }
    if (intentosMira++ < 15) { setTimeout(aplicarMira, 60); return; }
    intentosMira = 0; quiereMira = false; miraPendiente = true; decir('Haz clic en el juego para activar la mira', 4000);
  };
  // Se pide el movimiento crudo del mouse (sin la aceleración de Windows); si el sistema no lo da, el normal. Con el motor no:
  // Windows entrega el crudo a uno solo dentro del programa, y ese es el lector.
  let pedido;
  try { pedido = document.body.requestPointerLock(conMotor || sinCrudo ? undefined : { unadjustedMovement: true }); } catch { pedido = null; }
  if (!pedido || !pedido.catch) return;
  pedido.catch((e) => {
    if (conMotor || sinCrudo || !e || e.name !== 'NotSupportedError') return fallo();
    sinCrudo = true; // no se vuelve a pedir
    const otro = document.body.requestPointerLock();
    if (otro && otro.catch) otro.catch(fallo);
  });
}
/**
 * Tecla maestra: cambia entre cursor y mira al instante, al pulsarla. Si se mantiene, el cambio dura solo mientras está
 * pulsada: sirve para tocar algo del juego sin dejar de apuntar.
 */
const MAESTRA_MS = 300;
let maestraDesde = 0;
function maestra(abajo) {
  const larga = !abajo && maestraDesde && performance.now() - maestraDesde > MAESTRA_MS;
  maestraDesde = abajo ? performance.now() : 0;
  if (!mira || (!abajo && !larga)) return;
  quiereMira = !quiereMira; intentosMira = 0;
  aplicarMira();
}
/**
 * El sistema tarda un instante en capturar o soltar el mouse. Se guarda lo último que se pidió y, cuando termina cada
 * cambio, se comprueba: por rápido que se pulse la tecla, siempre se acaba en el modo pedido.
 */
let sinCrudo = false, quiereMira = false, cambiando = 0, intentosMira = 0;
function aplicarMira() {
  if (cambiando || quiereMira === apuntando) return;
  const este = cambiando = performance.now();
  setTimeout(() => { if (cambiando === este) { cambiando = 0; aplicarMira(); } }, 600); // por si el sistema no contesta
  if (quiereMira) activarMira(); else document.exitPointerLock();
}
window.addEventListener('gesto', aplicarMira);
/** Un pulso breve, para lo que no se mantiene pulsado (la rueda del mouse). */
function pulso(codigo) {
  if (!porTecla.has(codigo)) return;
  boton(codigo, true);
  setTimeout(() => boton(codigo, false), 50);
}
const enVideo = (e) => [((e.clientX - caja.x) / caja.width) * 100, ((e.clientY - caja.y) / caja.height) * 100];

window.addEventListener('keydown', (e) => {
  if (editando) {
    // Editando se puede escribir con normalidad. Esc no cierra el editor: antes se perdían así los cambios sin querer.
    if (e.code === atajos.editar) { e.preventDefault(); if (!e.repeat) dejarDeEditar(true); }
    return;
  }
  e.preventDefault();
  if (!perfil || enPausa) return;
  // Una tecla mantenida repite su pulsación. Los atajos y la tecla de la mira actúan una sola vez; una tecla del
  // juego solo se atiende de nuevo si la app la creía suelta (tras una pausa, por ejemplo).
  const esAtajo = e.code === 'F11' || e.code === perfil.cursor || Object.values(atajos).includes(e.code);
  if (e.repeat && (esAtajo || pulsadas.has(e.code))) return;
  // Los atajos van antes que las teclas del juego.
  if (e.code === atajos.terminar) return window.api.pedir('terminar');
  if (e.code === atajos.teclas) return verTeclas(document.body.classList.contains('ocultas'));
  if (e.code === atajos.editar) return editar();
  if (e.code === 'F11') return window.api.pedir('ventanaJuego', 'completa');
  if (e.code === perfil.cursor && mira) return maestra(true);
  pulsadas.add(e.code);
  boton(e.code, true);
  moverPalancas();
});
window.addEventListener('keyup', (e) => {
  if (editando) return;
  e.preventDefault();
  if (perfil && e.code === perfil.cursor) maestra(false);
  pulsadas.delete(e.code);
  boton(e.code, false);
  moverPalancas();
});
window.addEventListener('mousedown', (e) => {
  if (editando || enPausa || !perfil || e.target.closest('#marco, #flotante, #columna') || (!apuntando && e.clientX >= window.innerWidth - ancho)) return;
  e.preventDefault();
  if (`Mouse${e.button}` === perfil.cursor && mira) return maestra(true);
  if (miraPendiente) { miraPendiente = false; quiereMira = true; return aplicarMira(); }
  // Con la mira activa, todos los botones son los que tengas asignados. Con el cursor libre, el clic izquierdo
  // toca donde apuntas (para los menús) y los demás botones siguen haciendo lo asignado.
  if (apuntando || e.button !== 0) { boton(`Mouse${e.button}`, true); return; }
  const [x, y] = enVideo(e); cursorAbajo = true; document.body.classList.add('tocando'); tocar(ABAJO, DEDO_CURSOR, x, y);
});
window.addEventListener('wheel', (e) => {
  if (editando || !perfil || enPausa || !e.deltaY) return;
  const codigo = e.deltaY < 0 ? 'WheelUp' : 'WheelDown';
  if (codigo === perfil.cursor && mira) { maestra(true); maestraDesde = 0; } else pulso(codigo);
}, { passive: true });
window.addEventListener('auxclick', (e) => { if (!editando) e.preventDefault(); }); // los laterales no navegan
window.addEventListener('mouseup', (e) => {
  if (editando) return;
  if (perfil && `Mouse${e.button}` === perfil.cursor && mira) return maestra(false);
  if (apuntando || e.button !== 0) { boton(`Mouse${e.button}`, false); return; }
  if (cursorAbajo && e.button === 0) { const [x, y] = enVideo(e); cursorAbajo = false; document.body.classList.remove('tocando'); tocar(ARRIBA, DEDO_CURSOR, x, y); }
});
// El movimiento llega directo de Windows, a ritmo constante (ver electron/raton.js). El `mousemove` de la ventana, uno por
// cuadro, queda de reserva: si Windows no entrega nada mientras la ventana sí ve movimiento, se vuelve a él.
let directo = false, sinNoticias = 0, guardadoX = 0, guardadoY = 0;
function alRatonDirecto(m) {
  if ('listo' in m) { directo = m.listo; sinNoticias = 0; guardadoX = guardadoY = 0; return; }
  if (!directo || !apuntando || editando) return;
  sinNoticias = 0; guardadoX = guardadoY = 0;
  anotarAviso(m.dx);
  moverMira(m.dx, m.dy);
}
function movimientoDeVentana(e) {
  if (conMotor) { if (porVentana && (e.movementX || e.movementY)) window.api.pedir('movimiento', [e.movementX, e.movementY]); return; }
  medir.ventanaX += Math.abs(e.movementX);
  if (!directo) { if (e.movementX || e.movementY) anotarAviso(0); return moverMira(e.movementX, e.movementY); }
  if (!e.movementX && !e.movementY) return;
  guardadoX += e.movementX; guardadoY += e.movementY;
  if (++sinNoticias < 8) return;
  medir.reserva++;
  directo = false; // no llega nada: se usa este, sin perder lo que ya se movió
  moverMira(guardadoX, guardadoY);
}
window.addEventListener('mousemove', (e) => {
  if (editando) return;
  if (apuntando) return movimientoDeVentana(e);
  if (cursorAbajo) { const [x, y] = enVideo(e); tocar(MOVER, DEDO_CURSOR, x, y); }
});
window.addEventListener('contextmenu', (e) => { if (!editando) e.preventDefault(); });
document.addEventListener('pointerlockchange', () => {
  apuntando = document.pointerLockElement === document.body;
  if (!cambiando) quiereMira = apuntando; // lo soltó el sistema (Esc, otra ventana): se respeta
  cambiando = 0; intentosMira = 0;
  if (apuntando !== quiereMira) setTimeout(aplicarMira, 0);
  document.body.classList.toggle('apuntando', apuntando);
  // Cada vez que el mouse queda capturado se recuerda cómo recuperarlo.
  if (apuntando) {
    // Si se activó con el clic izquierdo aún pulsado, ese dedo se levanta: ya no es un toque directo.
    if (cursorAbajo) { cursorAbajo = false; document.body.classList.remove('tocando'); tocar(ARRIBA, DEDO_CURSOR, 50, 50); }
    escGlobal(porTecla.has('Escape')); window.api.pedir('ratonDirecto', true);
    if (perfil) decir(`${nombreTecla(perfil.cursor)} muestra el cursor`, 2500); pendX = 0; pendY = 0; ultimoEnvio = performance.now(); if (!relojCuadro && !conMotor) relojCuadro = requestAnimationFrame(cuadroMira); return;
  }
  escGlobal(false); directo = false; window.api.pedir('ratonDirecto', false);
  soltarMira();
  for (const c of ['Mouse0', 'Mouse1', 'Mouse2', 'Mouse3', 'Mouse4']) boton(c, false);
  if (perfil && !editando) decir(`${nombreTecla(perfil.cursor)} vuelve a la mira`, 2500);
});
window.addEventListener('blur', soltarTodo);
window.addEventListener('resize', encajar);
window.api.alJuego((dato) => {
  if (dato.porVentana) { porVentana = true; return; }
  if (dato.raton) return alRatonDirecto(dato.raton);
  if (dato.datos) return pintarDatos(dato.datos);
  if (dato.tecla) { if (apuntando && !enPausa) pulso(dato.tecla); return; }
  if (!('pausa' in dato)) return montar(dato);
  // En pausa no se toca nada: se sueltan los dedos y el mouse, y las teclas dejan de contar hasta volver.
  if (dato.pausa) { soltarTodo(); if (document.pointerLockElement) document.exitPointerLock(); }
  enPausa = dato.pausa; // la capa se esconde mientras tanto (ver electron/main.js)
});
}
