'use strict';
// Editor de teclas. Lo usan el panel (sobre una captura) y la capa del juego (en vivo, sobre el juego).
// No guarda nada por su cuenta: lee el perfil con `leer()` y entrega cada cambio completo con `escribir(perfil)`.
//
// Se usa como en otros emuladores: doble clic en el mapa pone un botón y espera su tecla; un clic en un botón cambia su
// tecla; arrastrarlo lo mueve; la × lo quita. Mientras se espera vale cualquier tecla (Esc también), los botones del
// mouse y la rueda. El clic izquierdo se asigna haciéndolo sobre el propio botón que espera.

const escaparHtml = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Los controles que se pueden poner: tipo, nombre y dibujo (20 × 20, de trazo). */
const CONTROLES = [
  ['toque', 'Tocar', 'M10 4a6 6 0 1 0 0 12a6 6 0 1 0 0-12'],
  ['repetido', 'Repetir', 'M10 7a3 3 0 1 0 0 6a3 3 0 1 0 0-6M10 3a7 7 0 1 0 0 14a7 7 0 1 0 0-14'],
  ['palanca', 'Caminar', 'M8 3h4v5h5v4h-5v5h-4v-5h-5v-4h5z'],
  ['mira', 'Apuntar', 'M10 5a5 5 0 1 0 0 10a5 5 0 1 0 0-10M10 2v5M10 13v5M2 10h5M13 10h5'],
  ['disparo', 'Disparar', 'M6 8a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0zM6 9h8M10 4v5'],
  ['libre', 'Mirar libre', 'M2.500 10c3-5 12-5 15 0c-3 5-12 5-15 0zM10 8a2 2 0 1 0 0 4a2 2 0 1 0 0-4'],
  ['deslizar', 'Deslizar', 'M3 10h14M6 7l-3 3l3 3M14 7l3 3l-3 3'],
  ['zoom', 'Zoom', 'M12 8l5-5M13 3h4v4M8 12l-5 5M7 17h-4v-4'],
  ['macro', 'Macro', 'M7 6l-4 4l4 4M13 6l4 4l-4 4M11 4l-2 12'],
];
const dibujoControl = (d) => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`;
const htmlPaleta = (dato) => CONTROLES.map(([t, n, d]) => `<button type="button" ${dato}="${t}">${dibujoControl(d)}<span>${n}</span></button>`).join('');
/** Los que llevan una sola tecla. */
const conTecla = (k) => ['toque', 'repetido', 'macro', 'libre'].includes(k.tipo);
const LADOS = { palanca: ['arriba', 'izquierda', 'abajo', 'derecha'], deslizar: ['arriba', 'izquierda', 'abajo', 'derecha'], zoom: ['acercar', 'alejar'] };
const CAMPOS = { arriba: 'Arriba', abajo: 'Abajo', izquierda: 'Izquierda', derecha: 'Derecha', acercar: 'Acercar', alejar: 'Alejar' };

/** El nombre de una tecla; los tres botones del mouse, además, con su dibujo. */
function htmlTecla(codigo) {
  const n = { Mouse0: 'M10 9h-4v-1a4 4 0 0 1 4-4z', Mouse1: 'M9 5h2v4h-2z', Mouse2: 'M10 9h4v-1a4 4 0 0 0-4-4z' }[codigo];
  if (!n) return escaparHtml(nombreTecla(codigo));
  return `<svg class="raton" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 8a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0zM6 9h8M10 4v5"/><path class="lleno" d="${n}"/></svg><span class="solo-lector">${escaparHtml(nombreTecla(codigo))}</span>`;
}
/** Lo que va dentro de cada control. Con `edita`, sus teclas se pueden pulsar una a una y salen los ajustes rápidos. */
function htmlFicha(k, { edita = false, escucha = '', cursor = '' } = {}) {
  const pieza = (campo, codigo, clase = '') => `<b class="pieza ${clase}${escucha === campo ? ' esperando' : ''}" ${edita ? `data-campo="${campo}" title="${CAMPOS[campo] || 'Tecla maestra'}"` : ''}>${escucha === campo ? '…' : codigo ? htmlTecla(codigo) : '+'}</b>`;
  const tirador = edita ? '<s class="tirador" title="Cambiar el tamaño"></s>' : '';
  if (LADOS[k.tipo]) {
    const centro = k.tipo === 'deslizar' ? '<svg class="centro" viewBox="0 0 40 40" aria-hidden="true"><path d="M4 20h32M20 4v32M9 15l-5 5l5 5M31 15l5 5l-5 5M15 9l5-5l5 5M15 31l5 5l5-5"/></svg>'
      : k.tipo === 'zoom' ? '<svg class="centro" viewBox="0 0 40 40" aria-hidden="true"><path d="M24 16l11-11M26 5h9v9M16 24l-11 11M14 35h-9v-9"/></svg>' : '';
    return centro + LADOS[k.tipo].filter((c) => edita || k[c]).map((c) => pieza(c, k[c], c)).join('') + tirador;
  }
  if (k.tipo === 'mira') {
    const eje = (campo, letra) => `<span class="eje"><s data-paso="${campo}" data-d="1" title="Subir ${letra}">▴</s><em>${letra} ${(k[campo] / 50).toFixed(2)}</em><s data-paso="${campo}" data-d="-1" title="Bajar ${letra}">▾</s></span>`;
    return `${eje('sx', 'X')}<span class="cruz">${pieza('cursor', cursor)}</span>${eje('sy', 'Y')}`;
  }
  const marca = { repetido: 'M10 7a3 3 0 1 0 0 6a3 3 0 1 0 0-6', libre: CONTROLES[5][2], macro: CONTROLES[8][2] }[k.tipo];
  return (escucha === 'tecla' ? '…' : htmlTecla(k.tecla)) + (marca ? `<i class="insignia">${dibujoControl(marca)}</i>` : '');
}

/** Completa los datos que cada tipo necesita, conservando los que ya tenga. */
function completarTecla(k) {
  if (conTecla(k)) k.tecla ??= '';
  if (k.tipo === 'palanca') Object.assign(k, { radio: k.radio ?? 11, arriba: k.arriba ?? 'KeyW', abajo: k.abajo ?? 'KeyS', izquierda: k.izquierda ?? 'KeyA', derecha: k.derecha ?? 'KeyD' });
  if (k.tipo === 'deslizar') Object.assign(k, { radio: k.radio ?? 14, arriba: k.arriba ?? '', abajo: k.abajo ?? '', izquierda: k.izquierda ?? '', derecha: k.derecha ?? '' });
  if (k.tipo === 'zoom') Object.assign(k, { radio: k.radio ?? 14, acercar: k.acercar ?? '', alejar: k.alejar ?? '' });
  if (k.tipo === 'repetido') k.veces ??= 8;
  if (k.tipo === 'mira') Object.assign(k, { sx: k.sx ?? 50, sy: k.sy ?? 45, invertir: k.invertir ?? false });
  if (k.tipo === 'macro') Object.assign(k, { modo: k.modo ?? 'juntos', pausa: k.pausa ?? 80, repetir: k.repetir ?? false, puntos: k.puntos ?? [] });
  return k;
}

class EditorTeclas {
  /** `reservadas()` devuelve las teclas que ya son atajos de la app: { código: para qué sirve }. */
  constructor({ leer, escribir, reservadas = () => ({}), alPintar = () => {}, cual = () => 0 }) {
    this.cual = cual; Object.assign(this, { pasado: [], futuro: [], dePerfil: null, serie: '' });
    this.alPintar = alPintar;
    this.leer = leer; this.escribir = escribir; this.reservadas = reservadas;
    this.aviso = ''; this.nuevo = -1; this.clicAnterior = null;
    this.sel = -1; this.escucha = ''; this.arrastre = null; this.pasando = 0;
    for (const fin of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(fin, () => { clearTimeout(this.pasando); this.pasando = 0; }); this.escena = null; this.panel = null;
    document.addEventListener('keydown', (e) => this.alTeclear(e), true);
    // Mientras se espera una tecla también vale cualquier botón del mouse o la rueda.
    // (Cada pulsación nueva empieza de cero: lo que hubiera que ignorar era solo del clic anterior.)
    document.addEventListener('mousedown', (e) => { this.tragarClic = false; this.sinMenu = false; this.alPulsarMouse(e); }, true);
    document.addEventListener('wheel', (e) => this.alGirarRueda(e), { capture: true, passive: false });
    document.addEventListener('click', (e) => { if (this.tragarClic) { this.tragarClic = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    document.addEventListener('auxclick', (e) => { if (this.tragarClic) { this.tragarClic = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    document.addEventListener('contextmenu', (e) => { if (this.sinMenu) { this.sinMenu = false; e.preventDefault(); } }, true);
  }
  get ocupado() { return !!this.escucha || !!this.arrastre || !!this.pasando; }

  /** Conecta el editor a un mapa (donde van las fichas) y a un panel (los datos del botón elegido). */
  montar(escena, panel) {
    this.escena = escena; this.panel = panel;
    if (escena.editor !== this) {
      escena.editor = this;
      escena.addEventListener('pointerdown', (e) => this.alBajar(e));
      escena.addEventListener('pointermove', (e) => this.alMover(e));
      escena.addEventListener('click', (e) => this.alClicEnMapa(e));
      // Clic derecho en un control: sus ajustes, sin cambiarle la tecla.
      escena.addEventListener('contextmenu', (e) => {
        const f = e.target.closest('.ficha');
        if (!this.leer() || this.sinMenu) return;
        e.preventDefault();
        if (f) { Object.assign(this, { sel: Number(f.dataset.i), escucha: '', nuevo: -1, aviso: '', verAjustes: 'todo' }); this.pintar(); }
      });
      for (const fin of ['pointerup', 'pointercancel']) escena.addEventListener(fin, () => this.alSoltar());
    }
    if (panel.editor !== this) {
      panel.editor = this;
      panel.addEventListener('click', (e) => this.alClic(e));
      panel.addEventListener('change', (e) => this.alCambiar(e));
      // Al ponerse a escribir un nombre o mover una barra se deja de esperar una tecla.
      panel.addEventListener('focusin', (e) => { if (this.escucha && e.target.matches('input')) this.callar(); });
      panel.addEventListener('input', (e) => { if (e.target.type === 'range') e.target.nextElementSibling.textContent = e.target.value + e.target.dataset.u; });
    }
    this.pintar();
  }

  /** Empieza de cero el historial: se llama al pasar a otro perfil. */
  olvidar() { this.pasado = []; this.futuro = []; this.dePerfil = this.cual(); this.serie = ''; }
  /** Deshace (o rehace) el último cambio de este perfil. */
  deshacer(rehacer = false) {
    if (this.dePerfil !== this.cual()) this.olvidar();
    const de = rehacer ? this.futuro : this.pasado, a = rehacer ? this.pasado : this.futuro;
    if (!de.length) return;
    a.push(structuredClone(this.leer()));
    Object.assign(this, { sel: -1, escucha: '', nuevo: -1, aviso: '', serie: '' });
    this.escribir(de.pop());
  }
  /** Copia el control elegido al lado. La mira no: solo hay una. */
  duplicar() {
    const k = this.leer().teclas[this.sel];
    if (!k || k.tipo === 'mira') return;
    this.cambiar((p) => { this.sel = p.teclas.push({ ...structuredClone(k), x: Math.min(98, k.x + 4), y: Math.min(96, k.y + 5) }) - 1; });
  }
  /** `serie`: los cambios seguidos del mismo tipo (una flecha mantenida) se deshacen de una vez. */
  cambiar(fn, serie = '') {
    if (this.dePerfil !== this.cual()) this.olvidar();
    const ahora = performance.now();
    if (!serie || serie !== this.serie || ahora - this.cuando > 800) { this.pasado.push(structuredClone(this.leer())); if (this.pasado.length > 100) this.pasado.shift(); }
    this.futuro = []; this.serie = serie; this.cuando = ahora;
    const p = structuredClone(this.leer());
    fn(p, p.teclas[this.sel] || {});
    this.escribir(p);
  }
  /** Añade un control en ese punto del mapa. Con `pedirTecla`, queda esperando la tecla que lo activará. */
  anadir(tipo, x = 50, y = 50, pedirTecla = false) {
    if (tipo === 'mira' && this.mira() >= 0) { this.sel = this.mira(); this.escucha = ''; return this.pintar(); } // solo hay una
    this.verAjustes = false; // recién puesto: lo normal es seguir añadiendo
    const disparo = tipo === 'disparo'; if (disparo) tipo = 'toque';
    const nombre = disparo ? 'Disparar' : { toque: 'Botón', palanca: 'Moverse', mira: 'Apuntar' }[tipo] || CONTROLES.find((c) => c[0] === tipo)[1];
    this.aviso = '';
    const nuevo = completarTecla({ tipo, nombre, ...(disparo ? { tecla: 'Mouse0' } : {}) });
    this.escucha = pedirTecla && conTecla(nuevo) && !nuevo.tecla ? 'tecla' : '';
    const lugar = (v, min, max) => Math.round(Math.min(max, Math.max(min, v)) * 10) / 10;
    this.cambiar((p) => {
      // Apuntar sin nada que dispare no sirve de mucho: se pone también el disparo, aparte, para llevarlo a su botón.
      if (tipo === 'mira' && !p.teclas.some((k) => k.tecla === 'Mouse0')) p.teclas.push({ tipo: 'toque', nombre: 'Disparar', tecla: 'Mouse0', x: 82, y: 68 });
      this.sel = p.teclas.push({ ...nuevo, x: lugar(x, 2, 98), y: lugar(y, 4, 96) }) - 1;
      this.nuevo = this.escucha ? this.sel : -1;
    });
  }
  quitar(i) { this.escucha = ''; this.nuevo = -1; this.aviso = ''; this.cambiar((p) => { p.teclas.splice(i, 1); this.sel = -1; }); }
  /** Deja de esperar la tecla sin redibujar, para no interrumpir lo que se esté tocando. */
  callar() {
    this.escucha = ''; this.nuevo = -1; this.aviso = '';
    const p = this.leer(), k = p.teclas[this.sel];
    this.panel.querySelectorAll('.capta[aria-pressed=true]').forEach((b) => { b.setAttribute('aria-pressed', 'false'); b.textContent = `${b.dataset.t}: ${nombreTecla(b.dataset.v === 'cursor' ? p.cursor : k && k[b.dataset.v])}`; });
    this.escena.querySelectorAll('.ficha.esperando').forEach((f) => { f.classList.remove('esperando'); if (k) f.innerHTML = htmlFicha(k, { edita: true, cursor: p.cursor }); });
    this.escena.querySelectorAll('.pieza.esperando').forEach((f) => { f.classList.remove('esperando'); const c = f.dataset.campo; f.innerHTML = htmlTecla(c === 'cursor' ? p.cursor : k && k[c]); });
  }
  /** Índice de la mira del perfil, o -1: solo puede haber una. */
  mira() { return this.leer().teclas.findIndex((k) => k.tipo === 'mira'); }

  // ---------- dibujo ----------
  ficha(k, i, punto) {
    // Un `div` y no un botón: dentro van piezas que también se pulsan (cada tecla, las flechas de X e Y, el tamaño).
    const f = document.createElement('div');
    f.setAttribute('role', 'button'); f.tabIndex = -1;
    f.className = `ficha ${punto < 0 ? k.tipo : 'punto'}`;
    f.dataset.i = i; f.dataset.p = punto;
    const lugar = punto < 0 ? k : k.puntos[punto];
    f.style.left = `${lugar.x}%`; f.style.top = `${lugar.y}%`;
    if (LADOS[k.tipo]) f.style.height = `${k.radio * 2}%`;
    const escucha = i === this.sel ? this.escucha : '';
    if (punto >= 0) f.textContent = String(punto + 2);
    else f.innerHTML = htmlFicha(k, { edita: true, escucha, cursor: this.leer().cursor });
    if (punto < 0 && escucha === 'tecla') f.classList.add('esperando');
    f.setAttribute('aria-pressed', String(i === this.sel));
    f.setAttribute('aria-label', punto < 0 ? k.nombre : `${k.nombre}, punto ${punto + 2}`);
    return f;
  }

  pintar() {
    const p = this.leer();
    if (!p || !this.escena || !this.panel) return;
    if (this.sel >= p.teclas.length) this.sel = -1;
    this.escena.querySelectorAll('.ficha, .quitar').forEach((f) => f.remove());
    p.teclas.forEach((k, i) => {
      this.escena.append(this.ficha(k, i, -1));
      if (k.tipo === 'macro') k.puntos.forEach((_, j) => this.escena.append(this.ficha(k, i, j)));
    });
    const elegido = p.teclas[this.sel];
    if (elegido) {
      const x = document.createElement('button');
      x.type = 'button'; x.className = 'quitar'; x.textContent = '×'; x.title = 'Quitar'; x.setAttribute('aria-label', `Quitar ${elegido.nombre}`);
      const c = this.escena.getBoundingClientRect(), r = LADOS[elegido.tipo] ? elegido.radio * 0.72 : 0;
      x.style.left = `${elegido.x + (r * c.height) / c.width}%`; x.style.top = `${elegido.y - r}%`;
      if (elegido.tipo === 'mira') x.classList.add('de-mira');
      this.escena.append(x);
    }
    const foco = document.activeElement && this.panel.contains(document.activeElement) ? document.activeElement.id : '';
    this.panel.innerHTML = this.htmlPanel(p);
    if (foco && document.getElementById(foco)) document.getElementById(foco).focus();
    this.alPintar();
  }

  htmlPanel(p) {
    const k = p.teclas[this.sel];
    if (!k) return '';
    const captar = (campo, titulo) => `<button type="button" class="boton capta" data-e="escucha" data-v="${campo}" data-t="${titulo}" aria-pressed="${this.escucha === campo}">${titulo}: ${this.escucha === campo ? 'pulsa una tecla…' : escaparHtml(campo === 'cursor' ? nombreTecla(p.cursor) : k[campo] ? nombreTecla(k[campo]) : '+')}</button>`;
    const rango = (campo, titulo, min, max, paso, u) => `<div class="nombre">${titulo}</div><div class="rango"><input type="range" aria-label="${titulo}" min="${min}" max="${max}" step="${paso}" value="${k[campo]}" data-c="${campo}" data-u="${u}"><output>${k[campo]}${u}</output></div>`;
    const sw = (campo, titulo) => `<div class="fila suelta"><div class="nombre">${titulo}</div><button type="button" class="sw" role="switch" aria-checked="${k[campo] === true}" aria-label="${titulo}" data-e="${campo}"><span></span></button></div>`;
    const mias = [k.tecla, ...(LADOS[k.tipo] || []).map((c) => k[c])].filter(Boolean);
    let cuerpo = conTecla(k) ? captar('tecla', 'Tecla') : '';
    if (LADOS[k.tipo]) cuerpo = `<div class="lados">${LADOS[k.tipo].map((c) => captar(c, CAMPOS[c])).join('')}</div>` + rango('radio', 'Tamaño', ...{ palanca: [3, 30], deslizar: [5, 40], zoom: [5, 35] }[k.tipo], 1, ' %');
    if (k.tipo === 'repetido') cuerpo += rango('veces', 'Toques por segundo', 2, 20, 1, '');
    if (k.tipo === 'mira') cuerpo = captar('cursor', 'Tecla maestra') + rango('sx', 'Sensibilidad X', 1, 200, 1, ' %') + rango('sy', 'Sensibilidad Y', 1, 200, 1, ' %') + sw('arrastre', 'Arrastrar el disparo') + sw('invertir', 'Invertir eje Y');
    if (k.tipo === 'macro') {
      cuerpo += `<div class="seg" role="group" aria-label="Cómo toca">${[['juntos', 'Todo a la vez'], ['secuencia', 'Uno tras otro']].map(([v, t]) => `<button type="button" data-e="modo" data-v="${v}" aria-pressed="${k.modo === v}">${t}</button>`).join('')}</div>
      ${k.modo === 'secuencia' ? rango('pausa', 'Pausa', 20, 1000, 10, ' ms') + sw('repetir', 'Repetir al mantener') : ''}
      <div class="nombre">Puntos: ${k.puntos.length + 1}</div>
      <div class="trio"><button type="button" class="boton" data-e="mas">Añadir punto</button><button type="button" class="boton" data-e="menos" ${k.puntos.length ? '' : 'disabled'}>Quitar el último</button></div>
`;
    }
    const deMira = mias.includes(p.cursor) && p.teclas.some((t) => t.tipo === 'mira') ? '<p class="alerta">Es la tecla maestra: en el juego cambiará entre cursor y mira.</p>' : '';
    return `<div class="editor">${this.aviso ? `<p class="alerta">${escaparHtml(this.aviso)}</p>` : ''}${cuerpo}${deMira}
    <label for="nombre-tecla">Nombre</label><input id="nombre-tecla" type="text" maxlength="40" value="${escaparHtml(k.nombre)}" data-c="nombre">
    <button type="button" class="boton" data-e="quitar">Eliminar</button>${k.tipo === 'mira' ? '' : '<button type="button" class="boton" data-e="duplicar">Duplicar</button>'}</div>`;
  }

  // ---------- eventos ----------
  alClic(e) {
    const b = e.target.closest('button[data-e]');
    if (!b) return;
    const { e: orden, v } = b.dataset;
    if (orden === 'escucha') { this.aviso = ''; this.nuevo = -1; this.escucha = this.escucha === v ? '' : v; return this.pintar(); }
    this.escucha = ''; this.nuevo = -1; this.aviso = '';
    if (orden === 'modo') this.cambiar((_, k) => { k.modo = v; });
    if (['repetir', 'arrastre', 'invertir'].includes(orden)) this.cambiar((_, k) => { k[orden] = !k[orden]; });
    if (orden === 'mas') this.cambiar((_, k) => { const n = k.puntos.length; k.puntos.push({ x: Math.min(96, k.x + 6 * (n + 1)), y: k.y }); });
    if (orden === 'menos') this.cambiar((_, k) => { k.puntos.pop(); });
    if (orden === 'quitar') this.quitar(this.sel);
    if (orden === 'duplicar') this.duplicar();
  }
  alCambiar(e) {
    const campo = e.target.dataset.c;
    if (campo) this.cambiar((_, k) => { k[campo] = e.target.type === 'range' ? Number(e.target.value) : e.target.value; });
  }
  /** Sin esperar ninguna tecla: Ctrl+Z, Ctrl+Y, Ctrl+D, Supr y las flechas para afinar el sitio. */
  atajo(e) {
    if (!this.escena || !this.escena.isConnected || !this.leer() || e.target.matches('input, select')) return false;
    const ctrl = e.ctrlKey || e.metaKey, elegido = this.sel >= 0;
    if (ctrl && (e.code === 'KeyZ' || e.code === 'KeyY')) this.deshacer(e.code === 'KeyY' || e.shiftKey);
    else if (ctrl && e.code === 'KeyD' && elegido) this.duplicar();
    else if (!ctrl && e.code === 'Delete' && elegido) this.quitar(this.sel);
    else if (!ctrl && elegido && /^Arrow/.test(e.code)) {
      const d = e.shiftKey ? 2 : 0.3, x = { ArrowLeft: -d, ArrowRight: d }[e.code] || 0, y = { ArrowUp: -d, ArrowDown: d }[e.code] || 0;
      const lugar = (v, min, max) => Math.round(Math.min(max, Math.max(min, v)) * 10) / 10;
      this.cambiar((_, k) => { k.x = lugar(k.x + x, 2, 98); k.y = lugar(k.y + y, 4, 96); }, `mover${this.sel}`);
    } else return false;
    return true;
  }
  alTeclear(e) {
    if (!this.escucha && this.atajo(e)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (!this.escucha || !this.panel || !this.panel.isConnected) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    const uso = this.reservadas()[e.code];
    // Una tecla que ya es un atajo nunca llegaría al juego: se dice, y se sigue esperando otra.
    if (uso || !TECLA_VALIDA.test(e.code)) { this.aviso = uso ? `${nombreTecla(e.code)} ya es un atajo: ${uso}. Pulsa otra.` : 'Esa tecla no se puede usar. Pulsa otra.'; return this.pintar(); }
    this.captar(e.code);
  }
  /** Guarda lo pulsado en el campo que estaba esperando. */
  captar(codigo) {
    const campo = this.escucha; this.escucha = ''; this.nuevo = -1; this.aviso = '';
    // La tecla de la mira es del perfil entero; las demás, del botón elegido.
    this.cambiar((p, k) => { if (campo === 'cursor') p.cursor = codigo; else k[campo] = codigo; });
  }
  alPulsarMouse(e) {
    if (!this.escucha || !this.panel || !this.panel.isConnected || e.button === 0) return;
    e.preventDefault(); e.stopImmediatePropagation();
    this.tragarClic = true; this.sinMenu = e.button === 2; // que este clic no pulse además lo que haya debajo
    this.captar(`Mouse${e.button}`);
  }
  alGirarRueda(e) {
    if (!this.escucha || !this.panel || !this.panel.isConnected || !e.deltaY) return;
    e.preventDefault(); e.stopImmediatePropagation();
    this.captar(e.deltaY < 0 ? 'WheelUp' : 'WheelDown');
  }
  alBajar(e) {
    const f = e.target.closest('.ficha');
    this.sobreFicha = !!f; // el clic que sigue es de esta ficha, aunque al redibujar ya sea otra
    if (!f || e.button !== 0) return;
    const i = Number(f.dataset.i), punto = Number(f.dataset.p);
    const paso = e.target.closest('[data-paso]');
    if (paso) { this.sel = i; this.escucha = ''; return this.pasar(paso.dataset.paso, Number(paso.dataset.d), 380); }
    // La pieza pulsada dice qué tecla se quiere cambiar: una dirección de la palanca, la maestra de la mira…
    const campo = e.target.closest('[data-campo]')?.dataset.campo || (conTecla(this.leer().teclas[i]) && punto < 0 ? 'tecla' : '');
    // Si se arrastra un botón recién puesto, se le seguirá pidiendo su tecla al soltarlo.
    this.verAjustes = !campo || campo === 'tecla'; // cambiar una tecla suelta no abre los ajustes
    const esperaba = !!campo && campo !== 'cursor' && this.escucha === campo && this.sel === i;
    this.sel = i; this.escucha = ''; this.aviso = '';
    this.escena.querySelectorAll('.quitar').forEach((x) => x.remove());
    this.arrastre = { f, i, p: punto, movido: false, campo, esperaba, tamano: !!e.target.closest('.tirador'), x0: e.clientX, y0: e.clientY };
    const k = punto < 0 ? this.leer().teclas[i] : this.leer().teclas[i].puntos[punto], c = this.escena.getBoundingClientRect();
    // Se arrastra desde donde se agarró: el control no salta al cursor.
    this.arrastre.difX = c.left + (k.x / 100) * c.width - e.clientX; this.arrastre.difY = c.top + (k.y / 100) * c.height - e.clientY;
    f.setPointerCapture(e.pointerId);
  }
  alMover(e) {
    const a = this.arrastre;
    if (!a || (!a.movido && Math.hypot(e.clientX - a.x0, e.clientY - a.y0) < 4)) return; // un clic con pulso no es un arrastre
    const c = this.escena.getBoundingClientRect();
    if (a.tamano) {
      const k = this.leer().teclas[a.i], [min, max] = { palanca: [3, 30], deslizar: [5, 40], zoom: [5, 35] }[k.tipo];
      const cx = c.left + (k.x / 100) * c.width, cy = c.top + (k.y / 100) * c.height;
      a.movido = true;
      a.radio = Math.round(Math.min(max, Math.max(min, (Math.hypot(e.clientX - cx, e.clientY - cy) / c.height) * 100)));
      a.f.style.height = `${a.radio * 2}%`;
      return;
    }
    a.x = Math.round(Math.min(98, Math.max(2, ((e.clientX + a.difX - c.left) / c.width) * 100)) * 10) / 10;
    a.y = Math.round(Math.min(96, Math.max(4, ((e.clientY + a.difY - c.top) / c.height) * 100)) * 10) / 10;
    if (!a.movido) { a.movido = true; this.alPintar(); }
    a.f.style.left = `${a.x}%`; a.f.style.top = `${a.y}%`;
  }
  alSoltar() {
    const a = this.arrastre;
    if (!a) return;
    this.arrastre = null;
    const k = this.leer().teclas[a.i];
    if (a.tamano) { this.nuevo = -1; return a.movido ? this.cambiar((p) => { p.teclas[a.i].radio = a.radio; }) : this.pintar(); }
    if (a.esperaba && !a.movido) { this.escucha = a.campo; return this.captar('Mouse0'); } // clic sobre el que espera: clic izquierdo
    // Un clic en un control pide su tecla nueva; si se arrastró, solo cuando aún no tiene.
    if (k && a.campo && (!a.movido || (a.campo === 'tecla' && !k.tecla))) this.escucha = a.campo; else this.nuevo = -1;
    if (!a.movido) return this.pintar();
    this.cambiar((p) => { const k = p.teclas[a.i]; Object.assign(a.p < 0 ? k : k.puntos[a.p], { x: a.x, y: a.y }); });
  }
  /** Las flechas de X e Y: un paso por clic y, si se mantiene, sigue subiendo o bajando. */
  pasar(campo, d, espera) {
    const k = this.leer().teclas[this.sel];
    if (!k) return;
    this.cambiar((_, q) => { q[campo] = Math.min(200, Math.max(1, Math.round(q[campo]) + d)); }, `${campo}${this.sel}`);
    this.pasando = setTimeout(() => this.pasar(campo, d, 45), espera);
  }
  /** Clic en el mapa: la × quita; en un sitio vacío, un clic deja de esperar y dos ponen un botón nuevo ahí. */
  alClicEnMapa(e) {
    if (e.button !== 0) return;
    if (e.target.closest('.quitar')) return this.quitar(this.sel);
    if (this.sobreFicha || e.target.closest('.ficha')) { this.clicAnterior = null; return; }
    const antes = this.clicAnterior;
    this.clicAnterior = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    if (antes && e.timeStamp - antes.t < 450 && Math.hypot(e.clientX - antes.x, e.clientY - antes.y) < 14) {
      this.clicAnterior = null;
      const c = this.escena.getBoundingClientRect();
      return this.anadir('toque', ((e.clientX - c.left) / c.width) * 100, ((e.clientY - c.top) / c.height) * 100, true);
    }
    // Un botón recién puesto al que no se le dio tecla no se queda estorbando.
    if (this.nuevo >= 0 && this.leer().teclas[this.nuevo] && !this.leer().teclas[this.nuevo].tecla) return this.quitar(this.nuevo);
    if (this.sel < 0 && !this.escucha) return;
    this.escucha = ''; this.nuevo = -1; this.aviso = ''; this.sel = -1; this.pintar();
  }
}
