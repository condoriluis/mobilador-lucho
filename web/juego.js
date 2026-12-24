'use strict';
// Capa del juego con mapeo propio. Tiene dos estados:
//  - jugando: convierte teclado y mouse en toques sobre la pantalla del celular;
//  - editando: las teclas se arrastran y se configuran encima del juego, en vivo.
// Cada botón usa sus propios «dedos» (identificadores), así se pueden pulsar varios a la vez.
{
const video = document.getElementById('video'), guia = document.getElementById('guia');
const barra = document.getElementById('barra'), panel = document.getElementById('panel'), marco = document.getElementById('marco');
const lateral = document.getElementById('lateral'), paleta = document.getElementById('paleta'), flotante = document.getElementById('flotante');
let altoMarco = 0;
const ABAJO = 0, ARRIBA = 1, MOVER = 2;
const DEDO_CURSOR = 999999, DEDOS_POR_BOTON = 40, TOQUE_MS = 35;
let atajos = { teclas: 'F1', editar: 'F2', volver: 'F8', terminar: 'F10' };
let ultimo = null, perfil = null, tamano = null, caja = { x: 0, y: 0, width: 1, height: 1 };
let enPausa = false, vertical = false;
let porTecla = new Map(), palancas = [], mira = null, apuntando = false, miraPendiente = false, cursorAbajo = false, relojGuia = 0;
let editando = false, borrador = null, indiceBorrador = 0;
const pulsadas = new Set(); // en el orden en que se pulsaron

const tocar = (accion, id, x, y) => window.api.toque(accion, id, x / 100, y / 100);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function decir(texto, ms = 4500) { guia.textContent = texto; clearTimeout(relojGuia); if (ms) relojGuia = setTimeout(() => { guia.textContent = ''; }, ms); }

function encajar() {
  // El video ocupa la ventana menos la barra de título, igual que la ventana de scrcpy que hay debajo.
  const W = window.innerWidth, H = window.innerHeight - altoMarco;
  const e = tamano ? Math.min(W / tamano.ancho, H / tamano.alto) : 1;
  const width = tamano ? tamano.ancho * e : W, height = tamano ? tamano.alto * e : H;
  caja = { x: (W - width) / 2, y: altoMarco + (H - height) / 2, width, height };
  Object.assign(video.style, { left: `${caja.x}px`, top: `${caja.y}px`, width: `${width}px`, height: `${height}px` });
}

function soltarTodo() {
  for (const b of new Set(porTecla.values())) soltarBoton(b);
  for (const p of palancas) soltarPalanca(p);
  recentrando = 0; soltarMira(); pendX = 0; pendY = 0; maestraDesde = 0; quiereMira = false;
  if (cursorAbajo) { cursorAbajo = false; document.body.classList.remove('tocando'); tocar(ARRIBA, DEDO_CURSOR, 50, 50); }
  pulsadas.clear();
}

/** Prepara el juego con un perfil: crea las fichas y los botones que escuchan cada tecla. */
function montar(dato) {
  ultimo = dato;
  tamano = dato.tamano; atajos = dato.atajos || atajos;
  altoMarco = dato.marco || 0;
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
  document.body.classList.toggle('ocultas', !dato.verTeclas);
  video.textContent = ''; porTecla = new Map(); palancas = []; mira = null;
  (vertical ? [] : perfil.teclas).forEach((k, i) => {
    const ficha = document.createElement('div');
    ficha.className = `ficha ${k.tipo}`;
    Object.assign(ficha.style, { left: `${k.x}%`, top: `${k.y}%` });
    const b = { ...k, id: (i + 1) * DEDOS_POR_BOTON, ficha, pulsado: false };
    if (k.tipo === 'toque' || k.tipo === 'macro') { if (!k.tecla) return; ficha.textContent = nombreTecla(k.tecla); porTecla.set(k.tecla, b); }
    if (k.tipo === 'palanca') { b.lista = false; b.turno = 0; ficha.style.height = `${k.radio * 2}%`; for (const t of [k.arriba, k.izquierda, k.abajo, k.derecha]) { const letra = document.createElement('i'); letra.textContent = nombreTecla(t); ficha.append(letra); } palancas.push(Object.assign(b, { activa: false, px: k.x, py: k.y })); }
    if (k.tipo === 'mira') { if (mira) return; ficha.hidden = true; mira = Object.assign(b, { activa: false, px: k.x, py: k.y }); }
    video.append(ficha);
  });
  if (document.pointerLockElement && !mira) document.exitPointerLock();
  // Como en otros emuladores, se empieza con el cursor libre para moverse por los menús; la mira se activa con su tecla.
  decir(vertical ? 'Abre tu juego' : mira ? `${nombreTecla(perfil.cursor)}: mira. ${nombreTecla(atajos.editar)}: editar teclas.` : `${nombreTecla(atajos.editar)}: editar teclas.`, 6000);
}

// ---------- palanca de movimiento ----------
// Un dedo real no salta del centro al borde: lo recorre. La palanca hace lo mismo en unos pocos pasos muy
// rápidos, porque hay juegos que no reconocen el salto de golpe y dejan la palanca trabada.
const RAMPA = [0.45, 0.8, 1], RAMPA_MS = 9;
async function arrancarPalanca(p) {
  const turno = ++p.turno; // si se suelta y se vuelve a pulsar enseguida, el arranque anterior se abandona
  tocar(ABAJO, p.id, p.x, p.y);
  for (const f of RAMPA) {
    await esperar(RAMPA_MS);
    if (!p.activa || p.turno !== turno) return;
    p.px = p.x + (p.ox - p.x) * f; p.py = p.y + (p.oy - p.y) * f;
    tocar(MOVER, p.id, p.px, p.py);
  }
  p.lista = true;
}
function soltarPalanca(p) {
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
    if (!dx && !dy) { soltarPalanca(p); continue; }
    const largo = Math.hypot(dx, dy);
    const proporcion = caja.height / caja.width; // el radio se mide sobre el alto del video
    const x = p.x + (dx / largo) * p.radio * proporcion, y = p.y + (dy / largo) * p.radio;
    if (p.ox === x && p.oy === y && p.activa) continue; // nada cambió: no se repite el envío
    p.ox = x; p.oy = y;
    if (!p.activa) { p.activa = true; p.lista = false; p.px = p.x; p.py = p.y; p.ficha.classList.add('pulsada'); arrancarPalanca(p); continue; }
    if (p.lista) { p.px = x; p.py = y; tocar(MOVER, p.id, x, y); } // si aún está arrancando, la rampa ya va hacia el sitio nuevo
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
  const b = porTecla.get(codigo);
  if (!b || b.pulsado === abajo) return;
  b.pulsado = abajo;
  if (b.tipo === 'macro' && b.modo === 'secuencia') {
    if (abajo && !b.corriendo) { b.ficha.classList.add('pulsada'); secuencia(b); }
    return;
  }
  puntosDe(b).forEach((p, n) => tocar(abajo ? ABAJO : ARRIBA, b.id + n, p.x, p.y));
  b.ficha.classList.toggle('pulsada', abajo);
}
function soltarBoton(b) {
  b.viva = false; // corta una secuencia en marcha tras el toque actual
  if (!b.pulsado) return;
  b.pulsado = false;
  if (!(b.tipo === 'macro' && b.modo === 'secuencia')) puntosDe(b).forEach((p, n) => tocar(ARRIBA, b.id + n, p.x, p.y));
  b.ficha.classList.remove('pulsada');
}

// ---------- mira con el mouse ----------
// La mira es un dedo que se mantiene apoyado y se arrastra con el mouse. Para que se sienta como en un emulador:
//  - usa el movimiento crudo del mouse, sin la aceleración de Windows, y tantas veces por segundo como el mouse dé;
//  - recorre toda la pantalla antes de tener que volver al centro, y si el mouse se detiene vuelve en ese momento,
//    cuando no se nota;
//  - al volver levanta el dedo, espera más de un cuadro del juego y apoya otro distinto, para que el juego no lo tome por
//    un arrastre hacia atrás. Lo que se mueva el mouse mientras tanto se guarda y se aplica después.
const MIRA_MS = 4, MIRA_PAUSA_MS = 18, MIRA_ASIENTO_MS = 8, MIRA_REPOSO_MS = 220, MIRA_REPOSO_LEJOS = 25;
// Cuántas cuentas del mouse recorren la pantalla con la sensibilidad al 50 %. Fijo: la mira va igual en ventana y a pantalla completa.
const MIRA_CUENTAS = 1000;
let pendX = 0, pendY = 0, ultimoEnvio = 0, recentrando = 0, vueltaMira = 0, relojCuadro = 0;
const dedoMira = () => mira.id + (mira.otro ? 1 : 0);
function empezarMira() {
  if (!mira || mira.activa) return;
  mira.activa = true; mira.otro = !mira.otro;
  // Un punto apenas distinto cada vez: hay juegos que ignoran un toque idéntico al anterior.
  mira.px = mira.x + (Math.random() - 0.5) * 0.6; mira.py = mira.y + (Math.random() - 0.5) * 0.6;
  tocar(ABAJO, dedoMira(), mira.px, mira.py);
}
function soltarMira() { if (mira && mira.activa) { mira.activa = false; tocar(ARRIBA, dedoMira(), mira.px, mira.py); } }
function recentrar() {
  soltarMira();
  const vuelta = recentrando = ++vueltaMira; // si entre tanto se suelta la mira, esta vuelta se abandona
  setTimeout(() => {
    if (recentrando !== vuelta) return;
    if (apuntando && !enPausa) empezarMira();
    setTimeout(() => { if (recentrando === vuelta) { recentrando = 0; enviarMira(); } }, MIRA_ASIENTO_MS);
  }, MIRA_PAUSA_MS);
}
/** Qué parte de un avance `d` desde `v` cabe entre `a` y `b`, de 0 a 1. */
const cabe = (v, d, a, b) => Math.max(0, d > 0 && v + d > b ? (b - v) / d : d < 0 && v + d < a ? (a - v) / d : 1);
function enviarMira() {
  if (!mira || !apuntando || enPausa || recentrando || (!pendX && !pendY)) return;
  ultimoEnvio = performance.now();
  empezarMira();
  const dx = (pendX / MIRA_CUENTAS) * 100 * (mira.sx / 50), dy = (pendY / MIRA_CUENTAS) * (caja.width / caja.height) * 100 * (mira.sy / 50) * (mira.invertir ? -1 : 1);
  const f = Math.min(cabe(mira.px, dx, 3, 97), cabe(mira.py, dy, 5, 95));
  mira.px = Math.min(97, Math.max(3, mira.px + dx * f)); mira.py = Math.min(95, Math.max(5, mira.py + dy * f));
  if (f > 0) tocar(MOVER, dedoMira(), mira.px, mira.py);
  if (f < 1) { pendX *= 1 - f; pendY *= 1 - f; recentrar(); } // el resto se aplica después de volver
  else { pendX = 0; pendY = 0; }
}
/** Suma el movimiento del mouse y lo envía, como mucho, cada pocos milisegundos. */
function moverMira(e) {
  if (!mira || !apuntando || enPausa) return;
  pendX += e.movementX; pendY += e.movementY;
  if (performance.now() - ultimoEnvio >= MIRA_MS) enviarMira();
}
/** Cada cuadro se envía lo que haya quedado sin salir, para que el final de cada giro no se pierda. */
function cuadroMira() {
  enviarMira();
  if (mira && mira.activa && !recentrando && apuntando && performance.now() - ultimoEnvio > MIRA_REPOSO_MS && Math.hypot(mira.px - mira.x, mira.py - mira.y) > MIRA_REPOSO_LEJOS) recentrar();
  relojCuadro = apuntando ? requestAnimationFrame(cuadroMira) : 0; }

// ---------- edición en vivo ----------
/** Un botón normal no abre ningún panel: solo espera su tecla. Palanca, mira y macro sí tienen ajustes, al lado contrario. */
function acomodarPanel() {
  const k = editando && borrador.teclas[editor.sel];
  lateral.hidden = !k || k.tipo === 'toque' || !!editor.arrastre;
  document.getElementById('pista').textContent = editor.aviso || (editor.escucha ? 'Pulsa la tecla' : 'Doble clic: botón nuevo');
  if (k) lateral.classList.toggle('izquierda', k.x > 50);
}
const editor = new EditorTeclas({ alPintar: acomodarPanel, leer: () => borrador, escribir: (nuevo) => { borrador = nuevo; editor.pintar(); },
  reservadas: () => ({ F11: 'Pantalla completa', [atajos.teclas]: 'Mostrar las teclas', [atajos.editar]: 'Editar las teclas', [atajos.volver]: 'Volver al juego', [atajos.terminar]: 'Terminar' }) });

function editar() {
  if (editando || !perfil) return;
  if (vertical) return decir('Abre primero el juego', 3000);
  if (document.pointerLockElement) document.exitPointerLock();
  soltarTodo();
  editando = true;
  borrador = structuredClone(perfil); indiceBorrador = ultimo.indice; // se guardará en este perfil, aunque el panel elija otro
  document.body.classList.add('editando');
  barra.hidden = false; flotante.hidden = true;
  Object.assign(editor, { sel: -1, escucha: '', nuevo: -1, aviso: '' });
  editor.montar(video, panel);
}
async function dejarDeEditar(guardar) {
  if (!editando) return;
  // Un nombre o un valor a medio escribir se da por terminado antes de guardar.
  if (guardar && document.activeElement && panel.contains(document.activeElement)) document.activeElement.blur();
  const nuevo = borrador;
  editando = false; borrador = null; editor.escucha = '';
  document.body.classList.remove('editando');
  barra.hidden = true; lateral.hidden = true; panel.textContent = '';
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
  if (b.dataset.m === 'teclas') return editando ? dejarDeEditar(true) : editar();
  if (b.dataset.m === 'cerrar') window.api.pedir('terminar'); else window.api.pedir('ventanaJuego', b.dataset.m);
});
flotante.addEventListener('click', () => editar());

// Paleta: cada control se arrastra hasta su sitio en el juego (o se pulsa, y aparece en el centro).
let arrastre = null;
function soltarControl(tipo, x, y) {
  if (tipo === 'mira' && editor.mira() >= 0) { editor.sel = editor.mira(); editor.pintar(); return; } // solo hay una mira
  editor.anadir(tipo, x, y, true);
}
paleta.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('button[data-t]');
  if (!b) return;
  arrastre = { tipo: b.dataset.t, x0: e.clientX, y0: e.clientY, fantasma: null, muestra: b.querySelector('.ficha') };
  b.setPointerCapture(e.pointerId);
});
paleta.addEventListener('pointermove', (e) => {
  if (!arrastre) return;
  if (!arrastre.fantasma) {
    if (Math.hypot(e.clientX - arrastre.x0, e.clientY - arrastre.y0) < 6) return;
    arrastre.fantasma = arrastre.muestra.cloneNode(true);
    arrastre.fantasma.id = 'fantasma';
    arrastre.fantasma.className = arrastre.fantasma.className.replace('muestra', '');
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
  if (e.type === 'pointerup' && x >= 0 && x <= 100 && y >= 0 && y <= 100 && !document.elementFromPoint(e.clientX, e.clientY)?.closest('#lateral, #barra, #marco')) soltarControl(a.tipo, x, y);
};
paleta.addEventListener('pointerup', finArrastre);
paleta.addEventListener('pointercancel', finArrastre);

barra.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-b]');
  if (!b) return;
  const orden = b.dataset.b;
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
    if (intentosMira++ < 15) { setTimeout(aplicarMira, 60); return; }
    intentosMira = 0; quiereMira = false; miraPendiente = true; decir('Haz clic en el juego para activar la mira', 4000);
  };
  // Se pide el movimiento crudo del mouse (sin la aceleración de Windows); si el sistema no lo da, el normal.
  let pedido;
  try { pedido = document.body.requestPointerLock(sinCrudo ? undefined : { unadjustedMovement: true }); } catch { pedido = null; }
  if (!pedido || !pedido.catch) return;
  pedido.catch((e) => {
    if (sinCrudo || !e || e.name !== 'NotSupportedError') return fallo();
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
  if (e.code === atajos.teclas) return document.body.classList.toggle('ocultas');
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
  if (editando || enPausa || !perfil || e.target.closest('#marco, #flotante')) return;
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
// Solo se usa `mousemove`: trae todo lo que se movió el mouse, sumado en cada cuadro. `pointerrawupdate` llega antes, pero no
// siempre llega con el mouse capturado, y mezclar los dos hacía que la mira respondiera a ratos.
window.addEventListener('mousemove', (e) => {
  if (editando) return;
  if (apuntando) return moverMira(e);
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
    escGlobal(porTecla.has('Escape'));
    if (perfil) decir(`${nombreTecla(perfil.cursor)} muestra el cursor`, 2500); pendX = 0; pendY = 0; empezarMira(); if (!relojCuadro) relojCuadro = requestAnimationFrame(cuadroMira); return;
  }
  escGlobal(false);
  recentrando = 0; soltarMira();
  for (const c of ['Mouse0', 'Mouse1', 'Mouse2', 'Mouse3', 'Mouse4']) boton(c, false);
  if (perfil && !editando) decir(`${nombreTecla(perfil.cursor)} vuelve a la mira`, 2500);
});
window.addEventListener('blur', soltarTodo);
window.addEventListener('resize', encajar);
window.api.alJuego((dato) => {
  if (dato.tecla) { if (apuntando && !enPausa) pulso(dato.tecla); return; }
  if (!('pausa' in dato)) return montar(dato);
  // En pausa no se toca nada: se sueltan los dedos y el mouse, y las teclas dejan de contar hasta volver.
  if (dato.pausa) { soltarTodo(); if (document.pointerLockElement) document.exitPointerLock(); }
  enPausa = dato.pausa; // la capa se esconde mientras tanto (ver electron/main.js)
});
}
