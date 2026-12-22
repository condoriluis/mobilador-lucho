'use strict';
// Motor del mapeo propio: convierte teclado y mouse en toques sobre la pantalla del celular.
// Cada botón usa su propio «dedo» (identificador), así se pueden pulsar varios a la vez.
{
const video = document.getElementById('video'), guia = document.getElementById('guia');
const ABAJO = 0, ARRIBA = 1, MOVER = 2;
const DEDO_CURSOR = 4000;
let perfil = null, tamano = null, caja = { x: 0, y: 0, width: 1, height: 1 };
let porTecla = new Map(), palancas = [], mira = null, apuntando = false, libre = false, cursorAbajo = false, relojGuia = 0;
const pulsadas = new Set();

const tocar = (accion, id, x, y) => window.api.toque(accion, id, x / 100, y / 100);
function decir(texto, ms = 4500) { guia.textContent = texto; clearTimeout(relojGuia); if (ms) relojGuia = setTimeout(() => { guia.textContent = ''; }, ms); }

function encajar() {
  const W = window.innerWidth, H = window.innerHeight;
  const e = tamano ? Math.min(W / tamano.ancho, H / tamano.alto) : 1;
  const width = tamano ? tamano.ancho * e : W, height = tamano ? tamano.alto * e : H;
  caja = { x: (W - width) / 2, y: (H - height) / 2, width, height };
  Object.assign(video.style, { left: `${caja.x}px`, top: `${caja.y}px`, width: `${width}px`, height: `${height}px` });
}

function soltarTodo() {
  for (const b of porTecla.values()) if (b.abajo) { b.abajo = false; tocar(ARRIBA, b.id, b.x, b.y); b.ficha.classList.remove('pulsada'); }
  for (const p of palancas) if (p.activa) { p.activa = false; tocar(ARRIBA, p.id, p.px, p.py); p.ficha.classList.remove('pulsada'); }
  if (mira && mira.activa) { mira.activa = false; tocar(ARRIBA, mira.id, mira.px, mira.py); }
  if (cursorAbajo) { cursorAbajo = false; tocar(ARRIBA, DEDO_CURSOR, 50, 50); }
  pulsadas.clear();
}

function montar(dato) {
  soltarTodo();
  perfil = dato.perfil; tamano = dato.tamano;
  document.body.classList.toggle('ocultas', !dato.verTeclas);
  encajar();
  video.textContent = ''; porTecla = new Map(); palancas = []; mira = null;
  perfil.teclas.forEach((k, i) => {
    const ficha = document.createElement('div');
    ficha.className = `ficha ${k.tipo}`;
    Object.assign(ficha.style, { left: `${k.x}%`, top: `${k.y}%` });
    const b = { ...k, id: i + 1, ficha, abajo: false };
    if (k.tipo === 'toque') { if (!k.tecla) return; ficha.textContent = nombreTecla(k.tecla); porTecla.set(k.tecla, b); }
    if (k.tipo === 'palanca') { ficha.style.height = `${k.radio * 2}%`; ficha.textContent = nombreTecla(k.arriba); palancas.push(Object.assign(b, { activa: false, px: k.x, py: k.y })); }
    if (k.tipo === 'mira') { if (mira) return; ficha.hidden = true; mira = Object.assign(b, { activa: false, px: k.x, py: k.y }); }
    video.append(ficha);
  });
  if (document.pointerLockElement && !mira) document.exitPointerLock();
  decir(mira ? `Haz clic sobre el juego para apuntar con el mouse. ${nombreTecla(perfil.cursor)} lo suelta. F1 muestra las teclas. F8 vuelve al juego. F10 termina.` : 'Haz clic sobre el juego y usa tus teclas. F1 muestra las teclas. F10 termina.', 7000);
}

// ---------- palanca de movimiento ----------
function moverPalancas() {
  for (const p of palancas) {
    const dx = (pulsadas.has(p.derecha) ? 1 : 0) - (pulsadas.has(p.izquierda) ? 1 : 0);
    const dy = (pulsadas.has(p.abajo) ? 1 : 0) - (pulsadas.has(p.arriba) ? 1 : 0);
    if (!dx && !dy) { if (p.activa) { p.activa = false; tocar(ARRIBA, p.id, p.px, p.py); p.ficha.classList.remove('pulsada'); } continue; }
    const largo = Math.hypot(dx, dy);
    const proporcion = caja.height / caja.width; // el radio se mide sobre el alto del video
    const x = p.x + (dx / largo) * p.radio * proporcion, y = p.y + (dy / largo) * p.radio;
    if (!p.activa) { p.activa = true; tocar(ABAJO, p.id, p.x, p.y); p.ficha.classList.add('pulsada'); }
    p.px = x; p.py = y;
    tocar(MOVER, p.id, x, y);
  }
}

// ---------- botones ----------
function boton(codigo, abajo) {
  const b = porTecla.get(codigo);
  if (!b || b.abajo === abajo) return !!b;
  b.abajo = abajo;
  tocar(abajo ? ABAJO : ARRIBA, b.id, b.x, b.y);
  b.ficha.classList.toggle('pulsada', abajo);
  return true;
}

// ---------- mira con el mouse ----------
function empezarMira() { if (mira && !mira.activa) { mira.activa = true; mira.px = mira.x; mira.py = mira.y; tocar(ABAJO, mira.id, mira.px, mira.py); } }
function soltarMira() { if (mira && mira.activa) { mira.activa = false; tocar(ARRIBA, mira.id, mira.px, mira.py); } }
function moverMira(e) {
  if (!mira || !apuntando) return;
  empezarMira();
  mira.px += (e.movementX / caja.width) * 100 * (mira.sx / 50);
  mira.py += (e.movementY / caja.height) * 100 * (mira.sy / 50);
  // Al llegar al borde de su zona, el dedo se levanta y vuelve al centro para seguir girando.
  if (Math.abs(mira.px - mira.x) > 22 || Math.abs(mira.py - mira.y) > 30 || mira.px < 2 || mira.px > 98 || mira.py < 2 || mira.py > 98) {
    soltarMira(); empezarMira(); return;
  }
  tocar(MOVER, mira.id, mira.px, mira.py);
}

const enVideo = (e) => [((e.clientX - caja.x) / caja.width) * 100, ((e.clientY - caja.y) / caja.height) * 100];

window.addEventListener('keydown', (e) => {
  e.preventDefault();
  if (e.repeat || !perfil) return;
  if (e.code === 'F10') return window.api.pedir('terminar');
  if (e.code === 'F1') return document.body.classList.toggle('ocultas');
  if (e.code === perfil.cursor && mira) { if (apuntando) document.exitPointerLock(); else { libre = false; document.body.requestPointerLock(); } return; }
  pulsadas.add(e.code);
  boton(e.code, true);
  moverPalancas();
});
window.addEventListener('keyup', (e) => {
  e.preventDefault();
  pulsadas.delete(e.code);
  boton(e.code, false);
  moverPalancas();
});
window.addEventListener('mousedown', (e) => {
  e.preventDefault();
  if (!perfil) return;
  if (mira && !apuntando && !libre) { document.body.requestPointerLock(); return; }
  if (apuntando) { boton(`Mouse${e.button}`, true); return; }
  if (e.button === 0) { const [x, y] = enVideo(e); cursorAbajo = true; tocar(ABAJO, DEDO_CURSOR, x, y); }
});
window.addEventListener('mouseup', (e) => {
  if (apuntando) { boton(`Mouse${e.button}`, false); return; }
  if (cursorAbajo && e.button === 0) { const [x, y] = enVideo(e); cursorAbajo = false; tocar(ARRIBA, DEDO_CURSOR, x, y); }
});
window.addEventListener('mousemove', (e) => {
  if (apuntando) return moverMira(e);
  if (cursorAbajo) { const [x, y] = enVideo(e); tocar(MOVER, DEDO_CURSOR, x, y); }
});
window.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('pointerlockchange', () => {
  apuntando = document.pointerLockElement === document.body;
  document.body.style.cursor = apuntando ? 'none' : 'default';
  if (apuntando) empezarMira();
  else { libre = true; soltarMira(); for (const c of ['Mouse0', 'Mouse1', 'Mouse2', 'Mouse3', 'Mouse4']) boton(c, false); if (perfil) decir(`Cursor libre: haz clic para tocar la pantalla. ${nombreTecla(perfil.cursor)} vuelve a apuntar.`, 3500); }
});
window.addEventListener('blur', soltarTodo);
window.addEventListener('resize', encajar);
window.api.alJuego((dato) => {
  if (!('pausa' in dato)) return montar(dato);
  // En pausa la capa deja pasar los clics y solo muestra cómo volver.
  if (dato.pausa) soltarTodo();
  document.body.classList.toggle('pausa', dato.pausa);
  document.getElementById('pausa').hidden = !dato.pausa;
  if (!dato.pausa && perfil) decir(mira ? 'Haz clic sobre el juego para apuntar.' : 'Listo: usa tus teclas.', 2500);
});
}
