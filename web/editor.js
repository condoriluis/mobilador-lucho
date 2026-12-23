'use strict';
// Editor de teclas. Lo usan el panel (sobre una captura) y la capa del juego (en vivo, sobre el juego).
// No guarda nada por su cuenta: lee el perfil con `leer()` y entrega cada cambio completo con `escribir(perfil)`.

const TIPOS_DE_TECLA = [['toque', 'Toque'], ['palanca', 'Palanca'], ['mira', 'Mira'], ['macro', 'Macro']];
const escaparHtml = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Completa los datos que cada tipo necesita, conservando los que ya tenga. */
function completarTecla(k) {
  if (k.tipo === 'toque' || k.tipo === 'macro') k.tecla ??= '';
  if (k.tipo === 'palanca') Object.assign(k, { radio: k.radio ?? 11, arriba: k.arriba ?? 'KeyW', abajo: k.abajo ?? 'KeyS', izquierda: k.izquierda ?? 'KeyA', derecha: k.derecha ?? 'KeyD' });
  if (k.tipo === 'mira') Object.assign(k, { sx: k.sx ?? 50, sy: k.sy ?? 45, invertir: k.invertir ?? false });
  if (k.tipo === 'macro') Object.assign(k, { modo: k.modo ?? 'juntos', pausa: k.pausa ?? 80, repetir: k.repetir ?? false, puntos: k.puntos ?? [] });
  return k;
}

class EditorTeclas {
  constructor({ leer, escribir }) {
    this.leer = leer; this.escribir = escribir;
    this.sel = 0; this.escucha = ''; this.arrastre = null; this.escena = null; this.panel = null;
    document.addEventListener('keydown', (e) => this.alTeclear(e), true);
    // Mientras se espera una tecla también vale cualquier botón del mouse o la rueda.
    document.addEventListener('mousedown', (e) => this.alPulsarMouse(e), true);
    document.addEventListener('wheel', (e) => this.alGirarRueda(e), { capture: true, passive: false });
    document.addEventListener('click', (e) => { if (this.tragarClic) { this.tragarClic = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    document.addEventListener('auxclick', (e) => { if (this.tragarClic) { this.tragarClic = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    document.addEventListener('contextmenu', (e) => { if (this.sinMenu) { this.sinMenu = false; e.preventDefault(); } }, true);
  }
  get ocupado() { return !!this.escucha || !!this.arrastre; }

  /** Conecta el editor a un mapa (donde van las fichas) y a un panel (los datos del botón elegido). */
  montar(escena, panel) {
    this.escena = escena; this.panel = panel;
    if (escena.editor !== this) {
      escena.editor = this;
      escena.addEventListener('pointerdown', (e) => this.alBajar(e));
      escena.addEventListener('pointermove', (e) => this.alMover(e));
      for (const fin of ['pointerup', 'pointercancel']) escena.addEventListener(fin, () => this.alSoltar());
    }
    if (panel.editor !== this) {
      panel.editor = this;
      panel.addEventListener('click', (e) => this.alClic(e));
      panel.addEventListener('change', (e) => this.alCambiar(e));
      panel.addEventListener('input', (e) => { if (e.target.type === 'range') e.target.nextElementSibling.textContent = e.target.value + e.target.dataset.u; });
    }
    this.pintar();
  }

  cambiar(fn) {
    const p = structuredClone(this.leer());
    fn(p, p.teclas[this.sel]);
    this.escribir(p);
  }
  /** Añade un control en ese punto del mapa. Con `pedirTecla`, queda esperando la tecla que lo activará. */
  anadir(tipo, x = 50, y = 50, pedirTecla = false) {
    const nombre = { toque: 'Nuevo botón', palanca: 'Moverse', mira: 'Apuntar', macro: 'Macro' }[tipo];
    this.escucha = pedirTecla && (tipo === 'toque' || tipo === 'macro') ? 'tecla' : '';
    const lugar = (v, min, max) => Math.round(Math.min(max, Math.max(min, v)) * 10) / 10;
    this.cambiar((p) => { this.sel = p.teclas.push(completarTecla({ tipo, nombre, x: lugar(x, 2, 98), y: lugar(y, 4, 96) })) - 1; });
  }
  /** Índice de la mira del perfil, o -1: solo puede haber una. */
  mira() { return this.leer().teclas.findIndex((k) => k.tipo === 'mira'); }

  // ---------- dibujo ----------
  ficha(k, i, punto) {
    const f = document.createElement('button');
    f.type = 'button';
    f.className = `ficha ${punto < 0 ? k.tipo : 'punto'}`;
    f.dataset.i = i; f.dataset.p = punto;
    const lugar = punto < 0 ? k : k.puntos[punto];
    f.style.left = `${lugar.x}%`; f.style.top = `${lugar.y}%`;
    if (k.tipo === 'palanca') f.style.height = `${k.radio * 2}%`;
    f.textContent = punto >= 0 ? String(punto + 2) : k.tipo === 'palanca' ? [k.arriba, k.izquierda, k.abajo, k.derecha].map(nombreTecla).join(' ') : k.tipo === 'mira' ? 'Mira' : nombreTecla(k.tecla);
    f.setAttribute('aria-pressed', String(i === this.sel));
    f.setAttribute('aria-label', punto < 0 ? k.nombre : `${k.nombre}, punto ${punto + 2}`);
    return f;
  }

  pintar() {
    const p = this.leer();
    if (!p || !this.escena || !this.panel) return;
    if (this.sel >= p.teclas.length) this.sel = Math.max(0, p.teclas.length - 1);
    this.escena.querySelectorAll('.ficha').forEach((f) => f.remove());
    p.teclas.forEach((k, i) => {
      this.escena.append(this.ficha(k, i, -1));
      if (k.tipo === 'macro') k.puntos.forEach((_, j) => this.escena.append(this.ficha(k, i, j)));
    });
    const foco = document.activeElement && this.panel.contains(document.activeElement) ? document.activeElement.id : '';
    this.panel.innerHTML = this.htmlPanel(p);
    if (foco && document.getElementById(foco)) document.getElementById(foco).focus();
  }

  htmlPanel(p) {
    const k = p.teclas[this.sel];
    if (!k) return '<p class="ayuda">Añade un botón para empezar.</p>';
    const captar = (campo, titulo) => `<button type="button" class="boton capta" data-e="escucha" data-v="${campo}" aria-pressed="${this.escucha === campo}">${titulo}: ${this.escucha === campo ? 'pulsa una tecla o un botón del mouse…' : escaparHtml(nombreTecla(campo === 'cursor' ? p.cursor : k[campo]))}</button>`;
    const rango = (campo, titulo, min, max, paso, u) => `<div class="nombre">${titulo}</div><div class="rango"><input type="range" aria-label="${titulo}" min="${min}" max="${max}" step="${paso}" value="${k[campo]}" data-c="${campo}" data-u="${u}"><output>${k[campo]}${u}</output></div>`;
    const raton = '<p class="ayuda">Vale cualquier tecla, botón del mouse (también los laterales) o la rueda. Esc cancela.</p>';
    const usan = (o) => [o.tecla, o.arriba, o.abajo, o.izquierda, o.derecha].filter(Boolean);
    const mias = usan(k), otra = p.teclas.find((o, i) => i !== this.sel && usan(o).some((t) => mias.includes(t)));
    let cuerpo = '';
    if (k.tipo === 'toque') cuerpo = captar('tecla', 'Tecla') + raton;
    if (k.tipo === 'palanca') cuerpo = captar('arriba', 'Arriba') + captar('abajo', 'Abajo') + captar('izquierda', 'Izquierda') + captar('derecha', 'Derecha') + rango('radio', 'Recorrido', 3, 30, 1, ' %');
    if (k.tipo === 'mira') cuerpo = '<p class="ayuda">Mueve la cámara con el mouse. Colócala en una zona libre de botones, a la derecha.</p>' + captar('cursor', 'Activar o soltar la mira') + rango('sx', 'Sensibilidad horizontal', 1, 100, 1, ' %') + rango('sy', 'Sensibilidad vertical', 1, 100, 1, ' %')
      + `<div class="fila suelta"><div class="nombre">Invertir arriba y abajo</div><button type="button" class="sw" role="switch" aria-checked="${k.invertir === true}" aria-label="Invertir arriba y abajo" data-e="invertir"><span></span></button></div>`;
    if (k.tipo === 'macro') {
      cuerpo = `${captar('tecla', 'Tecla')}${raton}
      <div class="seg" role="group" aria-label="Cómo toca">${[['juntos', 'Todo a la vez'], ['secuencia', 'Uno tras otro']].map(([v, t]) => `<button type="button" data-e="modo" data-v="${v}" aria-pressed="${k.modo === v}">${t}</button>`).join('')}</div>
      <p class="ayuda">${k.modo === 'juntos' ? 'Mientras mantienes la tecla, se pulsan todos sus puntos a la vez.' : 'Toca sus puntos en orden: 1, 2, 3…'}</p>
      ${k.modo === 'secuencia' ? `${rango('pausa', 'Pausa entre toques', 20, 1000, 10, ' ms')}<div class="fila suelta"><div class="nombre">Repetir mientras mantengo la tecla</div><button type="button" class="sw" role="switch" aria-checked="${k.repetir}" aria-label="Repetir mientras mantengo la tecla" data-e="repetir"><span></span></button></div>` : ''}
      <div class="nombre">Puntos: ${k.puntos.length + 1}</div>
      <div class="trio"><button type="button" class="boton" data-e="mas">Añadir punto</button><button type="button" class="boton" data-e="menos" ${k.puntos.length ? '' : 'disabled'}>Quitar el último</button></div>
      <p class="ayuda">Arrastra cada punto numerado sobre el botón del juego que debe tocar.</p>`;
    }
    return `<div class="editor"><label for="nombre-tecla">Acción</label><input id="nombre-tecla" type="text" maxlength="40" value="${escaparHtml(k.nombre)}" data-c="nombre">
    <div class="seg" role="group" aria-label="Tipo">${TIPOS_DE_TECLA.map(([v, t]) => `<button type="button" data-e="tipo" data-v="${v}" aria-pressed="${k.tipo === v}">${t}</button>`).join('')}</div>
    ${cuerpo}${otra ? `<p class="alerta">Comparte tecla con «${escaparHtml(otra.nombre)}».</p>` : ''}
    <button type="button" class="boton" data-e="quitar">Eliminar botón</button></div>`;
  }

  // ---------- eventos ----------
  alClic(e) {
    const b = e.target.closest('button[data-e]');
    if (!b) return;
    const { e: orden, v } = b.dataset;
    if (orden === 'escucha') { this.escucha = this.escucha === v ? '' : v; return this.pintar(); }
    this.escucha = '';
    if (orden === 'tipo') this.cambiar((_, k) => { k.tipo = v; completarTecla(k); });
    if (orden === 'modo') this.cambiar((_, k) => { k.modo = v; });
    if (orden === 'repetir') this.cambiar((_, k) => { k.repetir = !k.repetir; });
    if (orden === 'invertir') this.cambiar((_, k) => { k.invertir = !k.invertir; });
    if (orden === 'mas') this.cambiar((_, k) => { const n = k.puntos.length; k.puntos.push({ x: Math.min(96, k.x + 6 * (n + 1)), y: k.y }); });
    if (orden === 'menos') this.cambiar((_, k) => { k.puntos.pop(); });
    if (orden === 'quitar') this.cambiar((p) => { p.teclas.splice(this.sel, 1); this.sel = 0; });
  }
  alCambiar(e) {
    const campo = e.target.dataset.c;
    if (campo) this.cambiar((_, k) => { k[campo] = e.target.type === 'range' ? Number(e.target.value) : e.target.value; });
  }
  alTeclear(e) {
    if (!this.escucha || !this.panel || !this.panel.isConnected) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.code === 'Escape' || !TECLA_VALIDA.test(e.code)) { this.escucha = ''; return this.pintar(); }
    this.captar(e.code);
  }
  /** Guarda lo pulsado en el campo que estaba esperando. */
  captar(codigo) {
    const campo = this.escucha; this.escucha = '';
    // La tecla de la mira es del perfil entero; las demás, del botón elegido.
    this.cambiar((p, k) => { if (campo === 'cursor') p.cursor = codigo; else k[campo] = codigo; });
  }
  alPulsarMouse(e) {
    if (!this.escucha || !this.panel || !this.panel.isConnected) return;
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
    if (!f) return;
    this.sel = Number(f.dataset.i); this.escucha = '';
    this.arrastre = { f, i: this.sel, p: Number(f.dataset.p), movido: false };
    f.setPointerCapture(e.pointerId);
  }
  alMover(e) {
    const a = this.arrastre;
    if (!a) return;
    const c = this.escena.getBoundingClientRect();
    a.x = Math.round(Math.min(98, Math.max(2, ((e.clientX - c.left) / c.width) * 100)) * 10) / 10;
    a.y = Math.round(Math.min(96, Math.max(4, ((e.clientY - c.top) / c.height) * 100)) * 10) / 10;
    a.f.style.left = `${a.x}%`; a.f.style.top = `${a.y}%`;
    a.movido = true;
  }
  alSoltar() {
    const a = this.arrastre;
    if (!a) return;
    this.arrastre = null;
    if (!a.movido) return this.pintar();
    this.cambiar((p) => { const k = p.teclas[a.i]; Object.assign(a.p < 0 ? k : k.puntos[a.p], { x: a.x, y: a.y }); });
  }
}
