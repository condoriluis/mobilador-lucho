'use strict';
// Editor de teclas. Lo usan el panel (sobre una captura) y la capa del juego (en vivo, sobre el juego).
// No guarda nada por su cuenta: lee el perfil con `leer()` y entrega cada cambio completo con `escribir(perfil)`.
//
// Se usa como en otros emuladores: doble clic en el mapa pone un botón y espera su tecla; un clic en un botón cambia su
// tecla; arrastrarlo lo mueve; la × lo quita. Mientras se espera vale cualquier tecla (Esc también), los botones del
// mouse y la rueda. El clic izquierdo se asigna haciéndolo sobre el propio botón que espera.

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
  /** `reservadas()` devuelve las teclas que ya son atajos de la app: { código: para qué sirve }. */
  constructor({ leer, escribir, reservadas = () => ({}), alPintar = () => {} }) {
    this.alPintar = alPintar;
    this.leer = leer; this.escribir = escribir; this.reservadas = reservadas;
    this.aviso = ''; this.nuevo = -1; this.clicAnterior = null;
    this.sel = 0; this.escucha = ''; this.arrastre = null; this.escena = null; this.panel = null;
    document.addEventListener('keydown', (e) => this.alTeclear(e), true);
    // Mientras se espera una tecla también vale cualquier botón del mouse o la rueda.
    // (Cada pulsación nueva empieza de cero: lo que hubiera que ignorar era solo del clic anterior.)
    document.addEventListener('mousedown', (e) => { this.tragarClic = false; this.sinMenu = false; this.alPulsarMouse(e); }, true);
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
      escena.addEventListener('click', (e) => this.alClicEnMapa(e));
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

  cambiar(fn) {
    const p = structuredClone(this.leer());
    fn(p, p.teclas[this.sel] || {});
    this.escribir(p);
  }
  /** Añade un control en ese punto del mapa. Con `pedirTecla`, queda esperando la tecla que lo activará. */
  anadir(tipo, x = 50, y = 50, pedirTecla = false) {
    const nombre = { toque: 'Botón', palanca: 'Moverse', mira: 'Apuntar', macro: 'Macro' }[tipo];
    this.aviso = '';
    this.escucha = pedirTecla && (tipo === 'toque' || tipo === 'macro') ? 'tecla' : '';
    const lugar = (v, min, max) => Math.round(Math.min(max, Math.max(min, v)) * 10) / 10;
    this.cambiar((p) => { this.sel = p.teclas.push(completarTecla({ tipo, nombre, x: lugar(x, 2, 98), y: lugar(y, 4, 96) })) - 1; this.nuevo = this.escucha ? this.sel : -1; });
  }
  quitar(i) { this.escucha = ''; this.nuevo = -1; this.aviso = ''; this.cambiar((p) => { p.teclas.splice(i, 1); this.sel = -1; }); }
  /** Deja de esperar la tecla sin redibujar, para no interrumpir lo que se esté tocando. */
  callar() {
    this.escucha = ''; this.nuevo = -1; this.aviso = '';
    const p = this.leer(), k = p.teclas[this.sel];
    this.panel.querySelectorAll('.capta[aria-pressed=true]').forEach((b) => { b.setAttribute('aria-pressed', 'false'); b.textContent = `${b.dataset.t}: ${nombreTecla(b.dataset.v === 'cursor' ? p.cursor : k && k[b.dataset.v])}`; });
    this.escena.querySelectorAll('.ficha.esperando').forEach((f) => { f.classList.remove('esperando'); f.textContent = nombreTecla(k && k.tecla); });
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
    if (punto < 0 && i === this.sel && this.escucha === 'tecla') { f.classList.add('esperando'); f.textContent = '…'; }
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
      x.style.left = `${elegido.x}%`; x.style.top = `${elegido.y}%`;
      this.escena.append(x);
    }
    const foco = document.activeElement && this.panel.contains(document.activeElement) ? document.activeElement.id : '';
    this.panel.innerHTML = this.htmlPanel(p);
    if (foco && document.getElementById(foco)) document.getElementById(foco).focus();
    this.alPintar();
  }

  htmlPanel(p) {
    const k = p.teclas[this.sel];
    if (!k) return '<p class="ayuda"><b>Doble clic</b> en el mapa para añadir un botón.</p>';
    const captar = (campo, titulo) => `<button type="button" class="boton capta" data-e="escucha" data-v="${campo}" data-t="${titulo}" aria-pressed="${this.escucha === campo}">${titulo}: ${this.escucha === campo ? 'pulsa una tecla…' : escaparHtml(nombreTecla(campo === 'cursor' ? p.cursor : k[campo]))}</button>`;
    const rango = (campo, titulo, min, max, paso, u) => `<div class="nombre">${titulo}</div><div class="rango"><input type="range" aria-label="${titulo}" min="${min}" max="${max}" step="${paso}" value="${k[campo]}" data-c="${campo}" data-u="${u}"><output>${k[campo]}${u}</output></div>`;
    const raton = this.escucha === 'tecla' ? '<p class="ayuda">Clic en el botón del mapa para usar el clic izquierdo.</p>' : '';
    const usan = (o) => [o.tecla, o.arriba, o.abajo, o.izquierda, o.derecha].filter(Boolean);
    const mias = usan(k), otra = p.teclas.find((o, i) => i !== this.sel && usan(o).some((t) => mias.includes(t)));
    let cuerpo = '';
    if (k.tipo === 'toque') cuerpo = captar('tecla', 'Tecla') + raton;
    if (k.tipo === 'palanca') cuerpo = captar('arriba', 'Arriba') + captar('abajo', 'Abajo') + captar('izquierda', 'Izquierda') + captar('derecha', 'Derecha') + rango('radio', 'Recorrido', 3, 30, 1, ' %');
    if (k.tipo === 'mira') cuerpo = '' + captar('cursor', 'Activar o soltar la mira') + rango('sx', 'Sensibilidad horizontal', 1, 200, 1, ' %') + rango('sy', 'Sensibilidad vertical', 1, 200, 1, ' %')
      + `<div class="fila suelta"><div class="nombre">Invertir arriba y abajo</div><button type="button" class="sw" role="switch" aria-checked="${k.invertir === true}" aria-label="Invertir arriba y abajo" data-e="invertir"><span></span></button></div>`;
    if (k.tipo === 'macro') {
      cuerpo = `${captar('tecla', 'Tecla')}${raton}
      <div class="seg" role="group" aria-label="Cómo toca">${[['juntos', 'Todo a la vez'], ['secuencia', 'Uno tras otro']].map(([v, t]) => `<button type="button" data-e="modo" data-v="${v}" aria-pressed="${k.modo === v}">${t}</button>`).join('')}</div>
      ${k.modo === 'secuencia' ? `${rango('pausa', 'Pausa entre toques', 20, 1000, 10, ' ms')}<div class="fila suelta"><div class="nombre">Repetir mientras mantengo la tecla</div><button type="button" class="sw" role="switch" aria-checked="${k.repetir}" aria-label="Repetir mientras mantengo la tecla" data-e="repetir"><span></span></button></div>` : ''}
      <div class="nombre">Puntos: ${k.puntos.length + 1}</div>
      <div class="trio"><button type="button" class="boton" data-e="mas">Añadir punto</button><button type="button" class="boton" data-e="menos" ${k.puntos.length ? '' : 'disabled'}>Quitar el último</button></div>
`;
    }
    const compartida = otra ? `<p class="alerta">Comparte tecla con ${escaparHtml(otra.nombre)}.</p>` : '';
    const deMira = mias.includes(p.cursor) && p.teclas.some((t) => t.tipo === 'mira') ? '<p class="alerta">Es la misma tecla que activa la mira: en el juego hará eso.</p>' : '';
    return `<div class="editor">${this.aviso ? `<p class="alerta">${escaparHtml(this.aviso)}</p>` : ''}${cuerpo}${deMira}${compartida}
    <label for="nombre-tecla">Nombre</label><input id="nombre-tecla" type="text" maxlength="40" value="${escaparHtml(k.nombre)}" data-c="nombre">
    <button type="button" class="boton" data-e="quitar">Eliminar</button></div>`;
  }

  // ---------- eventos ----------
  alClic(e) {
    const b = e.target.closest('button[data-e]');
    if (!b) return;
    const { e: orden, v } = b.dataset;
    if (orden === 'escucha') { this.aviso = ''; this.nuevo = -1; this.escucha = this.escucha === v ? '' : v; return this.pintar(); }
    this.escucha = ''; this.nuevo = -1; this.aviso = '';
    if (orden === 'modo') this.cambiar((_, k) => { k.modo = v; });
    if (orden === 'repetir') this.cambiar((_, k) => { k.repetir = !k.repetir; });
    if (orden === 'invertir') this.cambiar((_, k) => { k.invertir = !k.invertir; });
    if (orden === 'mas') this.cambiar((_, k) => { const n = k.puntos.length; k.puntos.push({ x: Math.min(96, k.x + 6 * (n + 1)), y: k.y }); });
    if (orden === 'menos') this.cambiar((_, k) => { k.puntos.pop(); });
    if (orden === 'quitar') this.quitar(this.sel);
  }
  alCambiar(e) {
    const campo = e.target.dataset.c;
    if (campo) this.cambiar((_, k) => { k[campo] = e.target.type === 'range' ? Number(e.target.value) : e.target.value; });
  }
  alTeclear(e) {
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
    // Si se arrastra un botón recién puesto, se le seguirá pidiendo su tecla al soltarlo.
    const esperaba = this.escucha === 'tecla' && this.sel === Number(f.dataset.i) && f.dataset.p === '-1';
    this.sel = Number(f.dataset.i); this.escucha = ''; this.aviso = '';
    this.escena.querySelectorAll('.quitar').forEach((x) => x.remove());
    this.arrastre = { f, i: this.sel, p: Number(f.dataset.p), movido: false, esperaba, x0: e.clientX, y0: e.clientY };
    f.setPointerCapture(e.pointerId);
  }
  alMover(e) {
    const a = this.arrastre;
    if (!a || (!a.movido && Math.hypot(e.clientX - a.x0, e.clientY - a.y0) < 4)) return; // un clic con pulso no es un arrastre
    const c = this.escena.getBoundingClientRect();
    a.x = Math.round(Math.min(98, Math.max(2, ((e.clientX - c.left) / c.width) * 100)) * 10) / 10;
    a.y = Math.round(Math.min(96, Math.max(4, ((e.clientY - c.top) / c.height) * 100)) * 10) / 10;
    if (!a.movido) { a.movido = true; this.alPintar(); }
    a.f.style.left = `${a.x}%`; a.f.style.top = `${a.y}%`;
  }
  alSoltar() {
    const a = this.arrastre;
    if (!a) return;
    this.arrastre = null;
    const k = this.leer().teclas[a.i];
    if (a.esperaba && !a.movido) { this.escucha = 'tecla'; return this.captar('Mouse0'); } // clic sobre el que espera: clic izquierdo
    // Un clic en un botón pide su tecla nueva; si se arrastró, solo cuando aún no tiene.
    if (k && a.p < 0 && (k.tipo === 'toque' || k.tipo === 'macro') && (!a.movido || !k.tecla)) this.escucha = 'tecla'; else this.nuevo = -1;
    if (!a.movido) return this.pintar();
    this.cambiar((p) => { const k = p.teclas[a.i]; Object.assign(a.p < 0 ? k : k.puntos[a.p], { x: a.x, y: a.y }); });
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
