'use strict';
// Capa del juego con mapeo propio. Tiene dos estados:
//  - jugando: convierte teclado y mouse en toques sobre la pantalla del celular;
//  - editando: las teclas se arrastran y se configuran encima del juego, en vivo.
// Cada botón usa sus propios «dedos» (identificadores), así se pueden pulsar varios a la vez.
{
const video = document.getElementById('video'), guia = document.getElementById('guia');
const panel = document.getElementById('panel'), marco = document.getElementById('marco');
const lateral = document.getElementById('lateral'), paleta = document.getElementById('paleta'), flotante = document.getElementById('flotante');
let altoMarco = 0, anchoPanel = 0;
paleta.innerHTML = htmlPaleta('data-t');
const ABAJO = 0, ARRIBA = 1, MOVER = 2;
const DEDO_CURSOR = 999999, DEDOS_POR_BOTON = 40, TOQUE_MS = 35;
let atajos = { teclas: 'F1', editar: 'F2', volver: 'F8', terminar: 'F10' };
let ultimo = null, perfil = null, tamano = null, caja = { x: 0, y: 0, width: 1, height: 1 };
let enPausa = false, vertical = false;
// porTecla: código → lo que hace. Una misma tecla puede mover varios controles a la vez.
let porTecla = new Map(), botones = [], palancas = [], mira = null, apuntando = false, miraPendiente = false, cursorAbajo = false, relojGuia = 0;
let editando = false, borrador = null, indiceBorrador = 0;
const pulsadas = new Set(); // en el orden en que se pulsaron

const tocar = (accion, id, x, y) => window.api.toque(accion, id, x / 100, y / 100);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function decir(texto, ms = 4500) { guia.textContent = texto; clearTimeout(relojGuia); if (ms) relojGuia = setTimeout(() => { guia.textContent = ''; }, ms); }

function encajar() {
  // El video ocupa la ventana menos la barra de título, igual que la ventana de scrcpy que hay debajo.
  const W = window.innerWidth - anchoPanel, H = window.innerHeight - altoMarco;
  const e = tamano ? Math.min(W / tamano.ancho, H / tamano.alto) : 1;
  const width = tamano ? tamano.ancho * e : W, height = tamano ? tamano.alto * e : H;
  caja = { x: (W - width) / 2, y: altoMarco + (H - height) / 2, width, height };
  Object.assign(video.style, { left: `${caja.x}px`, top: `${caja.y}px`, width: `${width}px`, height: `${height}px` });
}

function soltarTodo() {
  for (const lista of porTecla.values()) for (const a of lista) a.pulsado = false;
  for (const b of botones) soltarBoton(b);
  for (const p of palancas) soltarPalanca(p);
  recentrando = 0; soltarMira(); pendX = 0; pendY = 0; reparto = 0; maestraDesde = 0; quiereMira = false;
  if (cursorAbajo) { cursorAbajo = false; document.body.classList.remove('tocando'); tocar(ARRIBA, DEDO_CURSOR, 50, 50); }
  pulsadas.clear();
}

/** Prepara el juego con un perfil: crea las fichas y los botones que escuchan cada tecla. */
function montar(dato) {
  ultimo = dato;
  tamano = dato.tamano; atajos = dato.atajos || atajos;
  altoMarco = dato.marco || 0; anchoPanel = dato.panel || 0;
  document.body.classList.toggle('acoplado', !!anchoPanel);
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
  decir(vertical ? 'Abre tu juego' : mira ? `${nombreTecla(perfil.cursor)}: mira. ${nombreTecla(atajos.editar)}: editar teclas.` : `${nombreTecla(atajos.editar)}: editar teclas.`, 6000);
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
// La mira es un dedo que se mantiene apoyado y se arrastra con el mouse. Para que no se note:
//  - recorre toda la pantalla antes de tener que apoyarse de nuevo, y si el mouse se detiene lo hace en ese momento;
//  - al apoyarse en pleno giro se pone del lado contrario al movimiento, para tener más recorrido por delante;
//  - entre levantar, apoyar y mover pasa un cuadro del juego cada vez, para que el juego vea los tres pasos;
//  - lo que se movió el mouse mientras tanto se reparte en los envíos siguientes, sin dar un salto.
const MIRA_MS = 4, MIRA_REPOSO_MS = 160, MIRA_REPOSO_LEJOS = 14, MIRA_REPARTO = 5;
// Cuántas cuentas del mouse recorren la pantalla con la sensibilidad al 50 %. Fijo: la mira va igual en ventana y a pantalla completa.
const MIRA_CUENTAS = 1000;
let pendX = 0, pendY = 0, ultimoEnvio = 0, recentrando = 0, vueltaMira = 0, relojCuadro = 0, reparto = 0;
const dedoMira = () => mira.id + (mira.otro ? 1 : 0);
/** Un sitio para apoyar el dedo corrido hacia (dx, dy) desde la mira, sin caer sobre otro control. */
function apoyoDeMira(dx, dy) {
  const prop = caja.width / caja.height, derecha = mira.x >= 50;
  for (const t of [1, 0.66, 0.33]) {
    const x = mira.x + dx * 14 * t, y = mira.y + dy * 20 * t;
    if (x < (derecha ? 52 : 4) || x > 94 || y < 10 || y > 88) continue;
    if (perfil.teclas.some((k) => k.tipo !== 'mira' && Math.hypot((k.x - x) * prop, k.y - y) < 9 + (k.radio || 0))) continue;
    return [x, y];
  }
  return [mira.x, mira.y];
}
function empezarMira(dx = 0, dy = 0) {
  if (!mira || mira.activa) return;
  mira.activa = true; mira.otro = !mira.otro;
  const [x, y] = dx || dy ? apoyoDeMira(dx, dy) : [mira.x, mira.y];
  // Un punto apenas distinto cada vez: hay juegos que ignoran un toque idéntico al anterior.
  mira.px = x + (Math.random() - 0.5) * 0.6; mira.py = y + (Math.random() - 0.5) * 0.6;
  tocar(ABAJO, dedoMira(), mira.px, mira.py);
}
function soltarMira() { if (mira && mira.activa) { mira.activa = false; tocar(ARRIBA, dedoMira(), mira.px, mira.py); } }
function recentrar() {
  soltarMira();
  const vuelta = recentrando = ++vueltaMira; // si entre tanto se suelta la mira, esta vuelta se abandona
  setTimeout(() => {
    if (recentrando !== vuelta) return;
    if (apuntando && !enPausa) {
      const h = Math.abs(pendX), v = Math.abs(pendY), giro = mira.invertir ? -1 : 1;
      empezarMira(h > 2 && h > v * 0.4 ? -Math.sign(pendX) : 0, v > 2 && v > h * 0.4 ? -Math.sign(pendY) * giro : 0);
    }
    setTimeout(() => { if (recentrando === vuelta) { recentrando = 0; reparto = MIRA_REPARTO; enviarMira(); } }, cuadroMs());
  }, cuadroMs());
}
/** Qué parte de un avance `d` desde `v` cabe entre `a` y `b`, de 0 a 1. */
const cabe = (v, d, a, b) => Math.max(0, d > 0 && v + d > b ? (b - v) / d : d < 0 && v + d < a ? (a - v) / d : 1);
function enviarMira() {
  if (!mira || !apuntando || enPausa || (!pendX && !pendY)) return;
  const paso = (x, y) => [(x / MIRA_CUENTAS) * 100 * (mira.sx / 50), (y / MIRA_CUENTAS) * (caja.width / caja.height) * 100 * (mira.sy / 50) * (mira.invertir ? -1 : 1)];
  // Opcional: mientras se dispara, el mouse arrastra el propio botón de disparo, como hace el pulgar en el celular.
  // Mirar libre: mientras se mantiene su tecla, el mouse mueve ese dedo y la mira se queda donde está.
  const tiro = botones.find((b) => b.pulsado && b.tipo === 'libre') || (mira.arrastre && botones.find((b) => b.pulsado && b.tipo === 'toque' && b.tecla === 'Mouse0'));
  if (tiro) {
    const [dx, dy] = paso(pendX, pendY);
    pendX = 0; pendY = 0; ultimoEnvio = performance.now();
    tiro.fx = Math.min(98, Math.max(2, tiro.fx + dx)); tiro.fy = Math.min(96, Math.max(4, tiro.fy + dy));
    return tocar(MOVER, tiro.id, tiro.fx, tiro.fy);
  }
  if (recentrando) return;
  ultimoEnvio = performance.now();
  empezarMira();
  const parte = reparto > 1 ? 1 / reparto : 1, x = pendX * parte, y = pendY * parte;
  if (reparto) reparto--;
  const [dx, dy] = paso(x, y);
  const f = Math.min(cabe(mira.px, dx, 3, 97), cabe(mira.py, dy, 5, 95));
  mira.px = Math.min(97, Math.max(3, mira.px + dx * f)); mira.py = Math.min(95, Math.max(5, mira.py + dy * f));
  if (f > 0) tocar(MOVER, dedoMira(), mira.px, mira.py);
  pendX -= x * f; pendY -= y * f;
  if (parte === 1 && f === 1) { pendX = 0; pendY = 0; }
  if (f < 1) recentrar(); // lo que falta se aplica después de volver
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
  const quieta = mira && mira.activa && !recentrando && !pendX && !pendY && performance.now() - ultimoEnvio > MIRA_REPOSO_MS;
  // Disparando no se levanta el dedo: podría cortar la ráfaga.
  if (quieta && apuntando && Math.hypot(mira.px - mira.x, mira.py - mira.y) > MIRA_REPOSO_LEJOS && !botones.some((b) => b.pulsado)) recentrar();
  relojCuadro = apuntando ? requestAnimationFrame(cuadroMira) : 0;
}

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
  const k = borrador && borrador.teclas[editor.sel], ajustes = !!k && editor.verAjustes && !['toque', 'libre'].includes(k.tipo);
  lateral.classList.toggle('ajustes', ajustes);
  document.getElementById('titulo-panel').textContent = ajustes ? CONTROLES.find((c) => c[0] === k.tipo)[1] : 'Controles';
  lateral.classList.toggle('arrastrando', !!editor.arrastre && !anchoPanel);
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
  document.body.classList.remove('editando');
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
  if (b.dataset.m === 'teclas') return editando ? dejarDeEditar(true) : editar();
  if (b.dataset.m === 'cerrar') window.api.pedir('terminar'); else window.api.pedir('ventanaJuego', b.dataset.m);
});
flotante.addEventListener('click', () => editar());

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
  if (e.type === 'pointerup' && x >= 0 && x <= 100 && y >= 0 && y <= 100 && !document.elementFromPoint(e.clientX, e.clientY)?.closest('#lateral, #marco')) soltarControl(a.tipo, x, y);
};
paleta.addEventListener('pointerup', finArrastre);
paleta.addEventListener('pointercancel', finArrastre);

lateral.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-b]');
  if (!b) return;
  const orden = b.dataset.b;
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
// `mousemove` manda: trae todo el movimiento, pero uno por cuadro de esta ventana. `pointerrawupdate` llega antes y da más
// suavidad, pero no siempre llega. Se usa solo como adelanto y después de comprobar varias veces seguidas que suma lo mismo;
// cada `mousemove` corrige la cuenta, así que nunca se pierde ni se duplica nada.
let crudoX = 0, crudoY = 0, dadoX = 0, dadoY = 0, aciertos = 0;
window.addEventListener('pointerrawupdate', (e) => {
  if (editando || !apuntando) return;
  crudoX += e.movementX; crudoY += e.movementY;
  if (aciertos < 8) return;
  dadoX += e.movementX; dadoY += e.movementY;
  moverMira(e.movementX, e.movementY);
});
function movimientoSeguro(e) {
  const igual = Math.abs(crudoX - e.movementX) <= 1 && Math.abs(crudoY - e.movementY) <= 1;
  if (e.movementX || e.movementY) aciertos = igual ? Math.min(aciertos + 1, 100) : 0;
  const dx = e.movementX - dadoX, dy = e.movementY - dadoY;
  crudoX = crudoY = dadoX = dadoY = 0;
  if (dx || dy) moverMira(dx, dy);
}
window.addEventListener('mousemove', (e) => {
  if (editando) return;
  if (apuntando) return movimientoSeguro(e);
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
  if (dato.datos) return pintarDatos(dato.datos);
  if (dato.tecla) { if (apuntando && !enPausa) pulso(dato.tecla); return; }
  if (!('pausa' in dato)) return montar(dato);
  // En pausa no se toca nada: se sueltan los dedos y el mouse, y las teclas dejan de contar hasta volver.
  if (dato.pausa) { soltarTodo(); if (document.pointerLockElement) document.exitPointerLock(); }
  enPausa = dato.pausa; // la capa se esconde mientras tanto (ver electron/main.js)
});
}
