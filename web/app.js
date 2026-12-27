'use strict';
// Panel de Mobilador LcZ. Todo lo que hace pasa por window.api; aquí solo se dibuja y se recogen clics.
{
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icono = (d) => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`;
const DIBUJOS = {
  app: 'M6.500 2.500h7v15h-7zM9 15h2M9 6.500h2M9 9.500h2',
  propio: 'M2.500 6h15v8.500h-15zM5.500 9h1M9.500 9h1M13.500 9h1M6.500 11.500h7',
  directo: 'M5 3l10 6.500-4.500 1L13 15.500l-2 1-2.500-5L5 14.500z',
  celular: 'M6.500 2.500h7v15h-7zM9 15h2',
  atras: 'M11.500 5 6.500 10l5 5', inicio: 'M4 10l6-5.500 6 5.500M6 9v6.500h8V9', recientes: 'M5 5h10v10H5z',
  bajar: 'M4 8v4h2.500l3.500 3v-10L6.500 8zM13 10h4', subir: 'M4 8v4h2.500l3.500 3v-10L6.500 8zM13 10h4M15 8v4',
  captura: 'M3 6.500h3l1.500-2h5l1.500 2h3v9H3zM10 13.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
};
// Las tres formas de controlar el juego, con lo que hay que saber de cada una.
const CONTROLES_DEL_JUEGO = [
  ['app', 'App de teclas', 'K2er, GG Mouse Pro o Mobilador LcZ en el celular.'],
  ['propio', 'Mapeo propio', 'Sin otra app. Configura tus teclas aquí.'],
  ['directo', 'Directo', 'El mouse toca la pantalla.'],
];
const tarjetasControl = (activa) => `<div class="opciones" role="group" aria-label="Cómo controlas el juego">${CONTROLES_DEL_JUEGO.map(([v, t, d]) => `<button type="button" class="opcion" data-set="control" data-val="${v}" aria-pressed="${A().control === v}" ${activa ? 'disabled' : ''}><span class="titulo">${icono(DIBUJOS[v])}<span class="nombre">${t}</span></span><span class="ayuda">${d}</span></button>`).join('')}</div>`;

const TITULOS = { jugar: 'Jugar', teclas: 'Teclas', ajustes: 'Ajustes', celulares: 'Celular' };
const LENTAS = ['jugar', 'terminar', 'fondo', 'wifi', 'conectarIp', 'captura', 'elegir', 'activarMovil'];
let ultima = '';
let notaBuena = false, relojNota = 0; // los avisos de «hecho» se van solos; los de problema esperan a que los cierres
let renombrando = false;
let E = null, tab = 'jugar', fondo = '', escucha = '', nota = '', ocupada = '';

async function pedir(orden, dato) {
  if (LENTAS.includes(orden)) { ocupada = orden; pintar(); }
  const r = await window.api.pedir(orden, dato);
  if (LENTAS.includes(orden)) ocupada = '';
  if (r.error) { nota = r.error; notaBuena = false; }
  else if (r.dato && r.dato.ajustes) { E = r.dato; nota = ''; }
  else if (typeof r.dato === 'string' && !r.dato.startsWith('data:')) {
    nota = r.dato; notaBuena = true;
    clearTimeout(relojNota); relojNota = setTimeout(() => { if (notaBuena) { nota = ''; pintar(); } }, 4500);
  }
  // Las consultas que nadie pidió con un clic no redibujan encima de lo que estés escribiendo o arrastrando.
  if (orden === 'apps' && quieto()) pendientePintar = true; else pintar();
  return r.error ? null : r.dato;
}
const guardar = (cambio) => pedir('guardar', cambio);
const A = () => E.ajustes;
const perfil = () => A().perfiles[A().perfil];
const elegido = () => E.dispositivos.find((d) => d.serial === E.elegido) || null;

// ---------- piezas ----------
const fila = (titulo, ayuda, control) => `<div class="fila"><div class="texto"><div class="nombre">${titulo}</div>${ayuda ? `<div class="ayuda">${ayuda}</div>` : ''}</div>${control}</div>`;
const seg = (clave, opciones, titulo) => `<div class="seg" role="group" aria-label="${titulo}">${opciones.map(([v, t]) => `<button type="button" data-set="${clave}" data-val="${v}" aria-pressed="${A()[clave] === v}">${t}</button>`).join('')}</div>`;
const sw = (clave, titulo) => `<button type="button" class="sw" role="switch" aria-checked="${!!A()[clave]}" aria-label="${titulo}" data-cambia="${clave}"><span></span></button>`;
const rango = (clave, titulo, min, max, paso, unidad, valor = A()[clave], dato = 'data-set') => `<div class="rango"><input type="range" aria-label="${titulo}" min="${min}" max="${max}" step="${paso}" value="${valor}" ${dato}="${clave}"><output>${valor}${unidad}</output></div>`;
const fSeg = (clave, titulo, ayuda, opciones) => fila(titulo, ayuda, seg(clave, opciones, titulo));
const fSw = (clave, titulo, ayuda) => fila(titulo, ayuda, sw(clave, titulo));
const fRango = (clave, titulo, ayuda, min, max, paso, unidad) => fila(titulo, ayuda, rango(clave, titulo, min, max, paso, unidad));
const elige = (clave, titulo, opciones) => fila(titulo, '', `<select class="corto" aria-label="${titulo}" data-set="${clave}">${opciones.map(([v, t]) => `<option value="${v}" ${A()[clave] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`);
const grupo = (titulo, filas) => `<section class="tarjeta filas"><h2>${titulo}</h2>${filas.filter(Boolean).join('')}</section>`;
const tarjeta = (filas) => `<section class="tarjeta filas">${filas.join('')}</section>`;

// ---------- secciones ----------
const MODOS = [['frio', 'Menos calor', '1280 px, 60 FPS'], ['medio', 'Equilibrado', '1920 px, FPS del juego'], ['rapido', 'Menor latencia', '1600 px, FPS del juego'], ['maximo', 'Máxima calidad', 'Original, FPS del juego']];
const TAMANOS = [['800', '800 px'], ['1024', '1024 px'], ['1280', '1280 px'], ['1600', '1600 px'], ['1920', '1920 px'], ['0', 'Original']];
const FPS = [['0', 'Sin límite'], ['30', '30'], ['60', '60'], ['90', '90'], ['120', '120']];
const VENTANAS = [['normal', 'Ventana'], ['sinbordes', 'Sin bordes'], ['completa', 'Pantalla completa']];

function jugar() {
  const d = elegido(), a = A(), b = E.bateria, activa = E.sesion.activa;
  if (!E.listo) return '<section class="tarjeta vacio"><h2>Falta scrcpy</h2><p>La instalación está incompleta. Vuelve a instalar Mobilador LcZ.</p></section>';
  if (!d && E.adb === false) return '<section class="tarjeta vacio"><h2>No se pudo buscar celulares</h2><p>El programa que habla con el celular (ADB) no arrancó. Puede que un antivirus lo esté bloqueando. Cierra otros programas de Android y vuelve a abrir Mobilador LcZ.</p></section>';
  if (!d) {
    const espera = E.dispositivos.find((x) => x.estado === 'permiso');
    if (espera) return `<section class="tarjeta vacio"><span class="pastilla espera">Falta un paso</span><h2>Acepta el permiso en tu celular</h2><p>En la pantalla del celular apareció ¿Permitir depuración USB?. Toca <strong>Permitir</strong>.</p></section>`;
    return `<section class="tarjeta vacio"><span class="pastilla"><i class="latido"></i>Buscando tu celular</span><h2>Conecta tu celular por USB</h2>
      <ol class="pasos"><li><div class="nombre">Activa la depuración USB</div><div class="ayuda">Está en las opciones de desarrollador del celular.</div></li><li><div class="nombre">Conecta el cable</div><div class="ayuda">Uno que transmita datos, no solo carga.</div></li><li><div class="nombre">Toca Permitir</div><div class="ayuda">Aparece en el celular al conectarlo.</div></li></ol>
      <button type="button" class="boton" data-tab="celulares">Ver la guía paso a paso</button></section>`;
  }
  const caliente = b && b.temp !== null && b.temp >= a.aviso;
  const datos = [['FPS', activa ? (E.sesion.fps ?? '…') : '–'], ['Temperatura', b && b.temp !== null ? `${b.temp} °C` : '–', caliente], ['Ping', activa && E.sesion.ping !== null && E.sesion.ping !== undefined ? `${E.sesion.ping} ms` : '–'], ['Batería', b && b.nivel !== null ? `${b.nivel} %` : '–'], ['Imagen', activa && E.sesion.imagen ? `${E.sesion.imagen} px` : '–']];
  const modoAhora = E.sesion.propio ? 'propio' : a.control;
  const pista = { app: 'Activa antes la app de teclas en el celular.', propio: `Jugando, ${esc(nombreTecla(a.atajoEditar))} edita las teclas.`, directo: '' }[a.control];
  const mando = [['atras', 'Atrás'], ['inicio', 'Inicio'], ['recientes', 'Recientes'], ['bajar', 'Bajar volumen'], ['subir', 'Subir volumen'], ['captura', 'Captura de pantalla']];
  // Todo lo que se cambia a menudo está aquí: no hace falta salir de esta pantalla para jugar.
  return `<div class="inicio"><div class="columna"><section class="tarjeta equipo">
    <div class="quien">${icono(DIBUJOS.celular)}<div class="texto"><div class="grande">${esc(d.nombre)}</div><div class="ayuda">Android ${esc(d.android || '?')}${d.ancho ? `, ${d.ancho} × ${d.alto}` : ''}</div></div><span class="pastilla ${activa ? 'viva' : 'lista'}">${activa ? `Jugando con ${{ app: 'app de teclas', propio: 'mapeo propio', directo: 'control directo' }[modoAhora]}` : 'Listo para jugar'}</span></div>
    <div class="datos">${datos.map(([t, v, alerta]) => `<div><div class="ayuda">${t}</div><div class="cifra${alerta ? ' alerta' : ''}">${esc(v)}</div></div>`).join('')}</div>
    <div class="mando" role="group" aria-label="Botones del celular">${mando.map(([o, t]) => `<button type="button" class="redondo" data-accion="${o}" title="${t}" aria-label="${t}">${icono(DIBUJOS[o])}</button>`).join('')}<span class="hueco"></span><button type="button" class="enlace" data-carpeta="pictures">Capturas</button><button type="button" class="enlace" data-carpeta="videos">Grabaciones</button><button type="button" class="enlace" data-diagnostico>Copiar diagnóstico</button></div>
  </section>
  <section class="bloque"><h2>Control</h2>${tarjetasControl(false)}
    <p class="ayuda">${pista} ${a.control === 'directo' ? '' : `<button type="button" class="enlace" data-tab="teclas">${a.control === 'propio' ? 'Configurar mis teclas' : 'Configurar'}</button>`}</p></section>
  <section class="bloque"><h2>Calidad</h2>
    <div class="modos4" role="group" aria-label="Calidad">${MODOS.map(([m, t, q]) => `<button type="button" class="opcion" data-modo="${m}" aria-pressed="${E.modo === m}" ${activa && !E.sesion.propio ? 'disabled' : ''}><span class="nombre">${t}</span><span class="ayuda">${q}</span></button>`).join('')}</div></section></div>
  ${grupo('Ajustes rápidos', [
    elige('tam', 'Resolución', TAMANOS), elige('fps', 'FPS', FPS), fRango('bitrate', 'Imagen', '', 2, 60, 1, ' Mbps'),
    elige('ventana', 'Ventana', a.control === 'propio' ? VENTANAS.filter((v) => v[0] !== 'sinbordes') : VENTANAS),
    fSw('audio', 'Sonido en la PC', ''), fSw('pantallaOff', 'Apagar pantalla del celular', ''), fSw('grabar', 'Grabar la partida', ''),
    '<div class="fila"><button type="button" class="enlace" data-tab="ajustes">Todos los ajustes</button></div>'])}</div>`;
}

function teclas() {
  const a = A();
  // Aquí manda el mapa: elegir el modo ocupa solo un renglón.
  const cabeza = `<div class="seg fijo" role="group" aria-label="Cómo controlas el juego">${CONTROLES_DEL_JUEGO.map(([v, t]) => `<button type="button" data-set="control" data-val="${v}" aria-pressed="${a.control === v}">${t}</button>`).join('')}</div>`;
  if (a.control === 'app') {
    const apps = E.apps.length ? E.apps.map((x) => x.propia
      ? `<div class="fila"><div class="texto"><div class="nombre">${esc(x.nombre)}</div><div class="ayuda">Actívala cada vez que reinicies el celular.</div></div><button type="button" class="boton primario" data-activar-movil ${ocupada === 'activarMovil' ? 'disabled' : ''}>${ocupada === 'activarMovil' ? 'Activando…' : 'Activar en el celular'}</button><button type="button" class="boton" data-app="${x.id}">Abrir</button></div>`
      : `<div class="fila"><div class="texto"><div class="nombre">${esc(x.nombre)}</div></div><button type="button" class="boton" data-app="${x.id}">Abrir en el celular</button></div>`).join('')
      : `<div class="fila"><div class="texto"><div class="nombre">No se encontró ninguna app de teclas</div><div class="ayuda">Instala Mobilador LcZ, K2er o GG Mouse Pro en el celular.</div></div></div>`;
    return `${cabeza}<section class="tarjeta filas">${apps}${fRango('puntero', 'Velocidad del cursor', '0 deja la de tu celular.', -7, 7, 1, '')}<div class="fila"><div class="texto ayuda">${MOD_SCRCPY[a.modScrcpy]} suelta el mouse durante la partida.</div><button type="button" class="boton" data-buscar>Buscar de nuevo</button></div></section>${riesgo()}`;
  }
  if (a.control === 'directo') return cabeza;
  // Con mapeo propio, una app de teclas abierta en el celular mapearía a la vez.
  const abiertas = E.apps.filter((x) => x.abierta);
  const choque = abiertas.length ? `<section class="tarjeta filas">${abiertas.map((x) => `<div class="fila"><div class="texto"><div class="nombre alerta">${esc(x.nombre)} está abierta en el celular</div><div class="ayuda">Ciérrala: dos mapeos a la vez se estorban.</div></div><button type="button" class="boton" data-cerrar-app="${x.id}">Cerrarla en el celular</button></div>`).join('')}</section>` : '';
  return cabeza + choque + editor() + riesgo();
}
const riesgo = () => '<p class="ayuda nota">Algunos juegos, como Free Fire, pueden suspender cuentas por usar teclado y mouse.</p>';

// Botón que espera la siguiente tecla que pulses: sirve para los atajos y para la tecla del cursor.
function capturar(campo, titulo) {
  const valor = campo === 'cursor' ? perfil().cursor : A()[campo];
  return `<button type="button" class="boton capta" data-escucha="${campo}" aria-pressed="${escucha === campo}">${titulo ? `${titulo}: ` : ''}${escucha === campo ? 'Pulsa una tecla' : esc(nombreTecla(valor))}</button>`;
}

// El editor de teclas es el mismo que usa la capa del juego; aquí cada cambio se guarda al momento.
const editorTeclas = new EditorTeclas({
  cual: () => A().perfil,
  leer: () => (E ? perfil() : null),
  escribir: (nuevo) => { const perfiles = structuredClone(A().perfiles); perfiles[A().perfil] = nuevo; E.ajustes = { ...E.ajustes, perfiles }; editorTeclas.pintar(); guardar({ perfiles }); }, // se ve al instante; el guardado va detrás
  reservadas: () => ({ F11: 'Pantalla completa', [A().atajoTeclas]: 'Mostrar las teclas', [A().atajoEditar]: 'Editar las teclas', [A().atajoVolver]: 'Volver al juego', [A().atajoTerminar]: 'Terminar' }),
});

function editor() {
  const p = perfil(), a = A(), d = elegido();
  const proporcion = d && d.ancho ? `${Math.max(d.ancho, d.alto)} / ${Math.min(d.ancho, d.alto)}` : '20 / 9';
  const boton = (dato, titulo, d, mas = '') => `<button type="button" class="icono" ${dato} title="${titulo}" aria-label="${titulo}" ${mas}>${icono(d)}</button>`;
  const nombre = renombrando ? `<input type="text" id="nombre-perfil" maxlength="40" aria-label="Nombre del perfil" value="${esc(p.nombre)}" data-nombre-perfil>`
    : `<select id="perfil" aria-label="Perfil" data-perfil>${a.perfiles.map((x, i) => `<option value="${i}" ${i === a.perfil ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>`;
  return `<div class="estudio">
  <section class="tarjeta mapa">
    <div class="herramientas">${nombre}
      ${boton('data-renombrar', 'Cambiar el nombre', 'M4 16l1-4l8-8l3 3l-8 8zM11 6l3 3')}${boton('data-perfil-nuevo', 'Perfil nuevo', 'M10 4v12M4 10h12')}${boton('data-perfil-copia', 'Duplicar', 'M7 7h9v9h-9zM4 13v-9h9')}${boton('data-perfil-quita', 'Eliminar perfil', 'M4 6h12M8 6v-2h4v2M6 6l1 10h6l1-10', a.perfiles.length < 2 ? 'disabled' : '')}
      ${boton('data-importar', 'Importar perfil', 'M10 3v9M6 8l4 4l4-4M4 16h12')}${boton('data-exportar', 'Exportar perfil', 'M10 12v-9M6 7l4-4l4 4M4 16h12')}
      <span class="hueco"></span>${boton('data-deshacer', 'Deshacer (Ctrl Z)', 'M7.500 4 3.500 8l4 4M4 8h8a4 4 0 0 1 0 8H9')}${boton('data-fondo', 'Ver la pantalla del celular debajo', DIBUJOS.captura, ocupada === 'fondo' ? 'disabled' : '')}
      ${capturar('cursor', 'Cursor o mira')}</div>
    <div class="escena" id="escena" data-proporcion="${proporcion}">${fondo ? `<img src="${fondo}" alt="">` : ''}</div>
  </section>
  <section class="tarjeta controles"><div class="paleta">${htmlPaleta('data-anadir')}</div><div id="panel-tecla"></div></section></div>`;
}

const imagen = () => grupo('Imagen', [
  elige('tam', 'Resolución', TAMANOS), elige('fps', 'FPS máximos', FPS),
  elige('codec', 'Códec', [['h264', 'H.264, rápido'], ['h265', 'H.265'], ['av1', 'AV1']]),
  fRango('bitrate', 'Calidad de imagen', '', 2, 60, 1, ' Mbps'),
  elige('espera', 'Espera de video', [['0', '0 ms, rápido'], ['20', '20 ms'], ['50', '50 ms']]),
  fSw('gpu', 'Usar la gráfica de la PC', '')]);
const pantalla = () => grupo('Ventana del juego', A().control === 'propio' ? [
  elige('ventana', 'Tamaño', VENTANAS.filter((v) => v[0] !== 'sinbordes')),
  A().ventana !== 'completa' && fRango('juegoPct', 'Ventana', '', 30, 100, 5, ' %'),
  fSw('verDatos', 'Mostrar FPS y ping', ''), fSw('verTeclas', 'Mostrar las teclas', ''),
  fRango('opacidad', 'Opacidad de las teclas', '', 10, 100, 5, ' %'),
  elige('giro', 'Giro de la cámara (F3)', [['pausa', 'Normal'], ['dedos', 'Dos dedos'], ['seguido', 'Seguido'], ['continuo', 'Continuo (prueba)']]),
  elige('envio', 'Envío de la cámara', [['125', '125 Hz, recomendado'], ['250', '250 Hz'], ['500', '500 Hz'], ['1000', '1000 Hz']]),
] : [elige('ventana', 'Tamaño', VENTANAS), elige('ajuste', 'Ajuste', [['letterbox', 'Proporcional'], ['stretched', 'Estirar']]), fSw('encima', 'Siempre encima', '')]);
const movil = () => grupo('Celular', [
  fSw('pantallaOff', 'Apagar la pantalla', 'Calienta menos, pero la cámara puede ir menos fluida.'), fSw('despierto', 'Evitar que se duerma', ''),
  fRango('aviso', 'Avisar por temperatura', '', 38, 48, 1, ' °C'), fSw('auto', 'Bajar la resolución si se calienta', '')]);
const audio = () => grupo('Sonido', [fSw('audio', 'Sonido en la PC', 'Android 11 o superior.'),
  ...(A().audio ? [fSw('duplicar', 'También en el celular', 'Android 13 o superior.'),
    elige('acodec', 'Códec', [['opus', 'Opus'], ['aac', 'AAC'], ['flac', 'FLAC'], ['raw', 'Sin comprimir']]),
    ['opus', 'aac'].includes(A().acodec) && elige('abitrate', 'Calidad', [['64', '64 kbps'], ['128', '128 kbps'], ['192', '192 kbps'], ['256', '256 kbps']]),
    fRango('aespera', 'Espera', 'Súbela si se corta.', 20, 200, 10, ' ms')] : [])]);
const COLORES = [['cian', 'Cian'], ['violeta', 'Violeta'], ['rojo', 'Rojo'], ['verde', 'Verde']];
const apariencia = () => grupo('Color', [fila('Color de la app', '', `<div class="colores" role="group" aria-label="Color de la app">${COLORES.map(([v, t]) => `<button type="button" class="color ${v}" data-set="color" data-val="${v}" aria-pressed="${A().color === v}" title="${t}" aria-label="${t}"></button>`).join('')}</div>`)]);
const ajustes = () => `<div class="columnas"><div class="columna">${imagen()}${movil()}${apariencia()}</div><div class="columna">${pantalla()}${audio()}</div><div class="columna">${atajos()}</div></div>`;

// Teclas del juego del perfil actual que chocan con un atajo.
function choque(tecla) {
  const k = perfil().teclas.find((x) => [x.tecla, x.arriba, x.abajo, x.izquierda, x.derecha].includes(tecla));
  return k ? `<span class="alerta">También la usa ${esc(k.nombre)}.</span>` : '';
}
function atajos() {
  const a = A();
  return `${grupo('Atajos', [
    fila('Cursor o mira', '', capturar('cursor')), fila('Ver las teclas', choque(a.atajoTeclas), capturar('atajoTeclas')),
    fila('Editar las teclas', choque(a.atajoEditar), capturar('atajoEditar')), fila('Volver al juego', choque(a.atajoVolver), capturar('atajoVolver')),
    fila('Terminar', choque(a.atajoTerminar), capturar('atajoTerminar')),
    elige('modScrcpy', 'Soltar el mouse (app de teclas)', Object.entries(MOD_SCRCPY)),
    '<div class="fila"><button type="button" class="enlace" data-atajos-base>Restablecer atajos</button></div>'])}
  ${grupo('Mando', [fSw('mando', 'Usar el mando de la PC', 'Si el juego lo admite.')])}`;
}

const PASOS = [['Activa las opciones ocultas', 'En Ajustes, entra en Acerca del teléfono y toca siete veces Número de compilación.'], ['Enciende la depuración USB', 'Está en Opciones de desarrollador. En Xiaomi, activa también Depuración USB (ajustes de seguridad) y reinicia.'], ['Conecta el cable', 'Usa un cable que transmita datos, no solo carga.'], ['Acepta el permiso', 'Toca Permitir en el celular. Hazlo solo en tu propia PC.']];
function celulares() {
  const lista = E.dispositivos.map((d) => {
    const usado = d.serial === E.elegido;
    const texto = d.estado === 'listo' ? `Android ${esc(d.android || '?')}${d.ancho ? `, ${d.ancho} × ${d.alto}` : ''}, por ${d.wifi ? 'Wi-Fi' : 'USB'}` : d.estado === 'permiso' ? 'Toca Permitir en la pantalla del celular.' : 'Sin conexión. Vuelve a conectar el cable.';
    const botones = d.estado !== 'listo' ? '' : `${d.wifi ? `<button type="button" class="boton" data-desconectar="${esc(d.serial)}">Desconectar</button>` : `<button type="button" class="boton" data-wifi="${esc(d.serial)}" ${ocupada === 'wifi' ? 'disabled' : ''}>${ocupada === 'wifi' ? 'Conectando…' : 'Pasar a Wi-Fi'}</button>`}<button type="button" class="boton" data-elegir="${esc(d.serial)}" aria-pressed="${usado}">${usado ? 'En uso' : 'Usar'}</button>`;
    return `<div class="fila"><div class="texto"><div class="grande">${esc(d.nombre)}</div><div class="ayuda">${texto}</div></div><div class="acciones">${botones}</div></div>`;
  }).join('') || '<div class="fila"><div class="texto"><div class="nombre">No hay celulares conectados</div><div class="ayuda">Sigue los pasos de abajo.</div></div></div>';
  return `<section class="tarjeta filas">${lista}<form class="fila" id="ip-form"><div class="texto"><label for="ip">Conectar por Wi-Fi con la dirección del celular</label><input id="ip" type="text" inputmode="decimal" placeholder="192.168.1.20" autocomplete="off"></div><button type="submit" class="boton">Conectar</button></form></section>
  <section class="tarjeta"><h2>Preparar un celular nuevo</h2><ol class="pasos">${PASOS.map(([t, d]) => `<li><div class="nombre">${t}</div><div class="ayuda">${d}</div></li>`).join('')}</ol></section>
  <p class="ayuda nota">Mobilador LcZ ${esc(E.version)}, desarrollado por luchodev. Funciona con scrcpy, de Genymobile y Romain Vimont. <button type="button" class="enlace" data-licencias>Ver licencias</button></p>`;
}
const SECCIONES = { jugar, teclas, ajustes, celulares };

// ---------- dibujo ----------
function pintar() {
  if (!E) return;
  document.querySelectorAll('nav button').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'));
  $('#titulo').textContent = TITULOS[tab];
  const texto = nota || E.aviso;
  $('#aviso').hidden = !texto; $('#aviso-texto').textContent = texto;
  $('#aviso').classList.toggle('hecho', !!nota && notaBuena);
  const d = elegido();
  const espera = !d && E.dispositivos.some((x) => x.estado === 'permiso');
  document.documentElement.dataset.color = A().color;
  // Jugar y Terminar están siempre a la vista, en cualquier sección.
  const activa = E.sesion.activa, trabajando = ocupada === 'jugar' || ocupada === 'terminar';
  $('#partida').innerHTML = `<button type="button" class="estado" data-tab="celulares"><i class="punto ${d ? (activa ? 'vivo' : 'listo') : espera ? 'espera' : ''}"></i><span>${esc(d ? d.nombre : espera ? 'Acepta el permiso' : 'Sin celular')}</span></button>${activa && E.sesion.propio ? `<button type="button" class="boton" data-volver title="${esc(nombreTecla(A().atajoVolver))}">Volver</button>` : ''}<button type="button" class="jugar${activa ? ' activa' : ''}" data-jugar ${trabajando || (!d && !activa) ? 'disabled' : ''}>${activa ? 'Terminar' : ocupada === 'jugar' ? 'Conectando…' : 'Jugar'}</button>`;
  const foco = document.activeElement && document.activeElement.id;
  $('#vista').innerHTML = SECCIONES[tab]();
  colocar();
  if (foco && document.getElementById(foco)) document.getElementById(foco).focus();
}
function colocar() {
  const escena = $('#escena');
  if (!escena) return;
  escena.style.aspectRatio = escena.dataset.proporcion;
  editorTeclas.montar(escena, $('#panel-tecla'));
}
// Con el botón del mouse bajado no se redibuja: cambiar el botón a medio clic haría que el clic no llegara.
let pulsando = false, pendientePintar = false;
document.addEventListener('pointerdown', () => { pulsando = true; }, true);
for (const fin of ['pointerup', 'pointercancel']) document.addEventListener(fin, () => {
  pulsando = false;
  editorTeclas.alSoltar(); // un arrastre soltado fuera del mapa también termina
  if (pendientePintar) setTimeout(() => { if (pendientePintar && !quieto()) { pendientePintar = false; pintar(); } }, 0);
}, true);
const quieto = () => pulsando || editorTeclas.ocupado || escucha || (document.activeElement && ['INPUT', 'SELECT'].includes(document.activeElement.tagName));

function cambiarPerfiles(fn, indice) {
  const perfiles = structuredClone(A().perfiles);
  const nuevo = fn(perfiles);
  return guardar({ perfiles, perfil: nuevo ?? indice ?? A().perfil });
}

// ---------- eventos ----------
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !E) return;
  const d = b.dataset;
  if (d.tab) { tab = d.tab; nota = ''; escucha = ''; pintar(); if (tab === 'teclas' && A().control !== 'directo') pedir('apps'); }
  else if (d.set) guardar({ [d.set]: d.val }).then(() => { if (d.set === 'control' && d.val !== 'directo') pedir('apps'); });
  else if (d.cambia) guardar({ [d.cambia]: !A()[d.cambia] });
  else if (d.modo) pedir('modo', d.modo);
  else if ('jugar' in d) pedir(E.sesion.activa ? 'terminar' : 'jugar');
  else if ('volver' in d) pedir('volver');
  else if ('cerrarAviso' in d) { nota = ''; pedir('cerrarAviso'); }
  else if (d.accion) pedir(d.accion === 'captura' ? 'captura' : 'tecla', d.accion);
  else if (d.carpeta) pedir('carpeta', d.carpeta);
  else if ('activarMovil' in d) pedir('activarMovil');
  else if (d.app) pedir('abrirApp', d.app);
  else if (d.cerrarApp) pedir('cerrarApp', d.cerrarApp);
  else if ('buscar' in d) pedir('apps');
  else if (d.elegir) pedir('elegir', d.elegir);
  else if (d.wifi) pedir('wifi', d.wifi);
  else if (d.desconectar) pedir('desconectar', d.desconectar);
  else if ('licencias' in d) pedir('licencias');
  else if (d.escucha) { escucha = escucha === d.escucha ? '' : d.escucha; nota = ''; pintar(); }
  else if (d.anadir) editorTeclas.anadir(d.anadir, 50, 50, true);
  else if ('fondo' in d) pedir('fondo').then((img) => { if (img) { fondo = img; pintar(); } });
  else if ('atajosBase' in d) guardar({ teclaMaestra: 'AltLeft', atajoTeclas: 'F1', atajoEditar: 'F2', atajoVolver: 'F8', atajoTerminar: 'F10', modScrcpy: 'lalt,lsuper' });
  else if ('diagnostico' in d) pedir('diagnostico');
  else if ('deshacer' in d) editorTeclas.deshacer();
  else if ('importar' in d) pedir('importar');
  else if ('exportar' in d) pedir('exportar');
  else if ('renombrar' in d) { renombrando = !renombrando; pintar(); const c = $('#nombre-perfil'); if (c) { c.focus(); c.select(); } }
  else if ('perfilNuevo' in d) { editorTeclas.sel = -1; cambiarPerfiles((p) => p.push({ nombre: `Perfil ${p.length + 1}`, cursor: perfil().cursor, teclas: [] }) - 1); }
  else if ('perfilCopia' in d) cambiarPerfiles((p) => p.push({ ...structuredClone(p[A().perfil]), nombre: `${p[A().perfil].nombre} copia`.slice(0, 40) }) - 1);
  else if ('perfilQuita' in d) { editorTeclas.sel = -1; cambiarPerfiles((p) => { p.splice(A().perfil, 1); return 0; }).then(() => editorTeclas.olvidar()); }
});
document.addEventListener('input', (e) => {
  const i = e.target;
  if (i.type === 'range' && i.dataset.set) i.nextElementSibling.textContent = i.value + i.nextElementSibling.textContent.replace(/^[\d.]+/, '');
});
document.addEventListener('change', (e) => {
  const i = e.target, d = i.dataset;
  if (d.set) guardar({ [d.set]: i.tagName === 'SELECT' ? i.value : Number(i.value) });
  else if ('perfil' in d) { editorTeclas.sel = -1; guardar({ perfil: Number(i.value) }); }
  else if ('nombrePerfil' in d) cambiarPerfiles((p) => { p[A().perfil].nombre = i.value; });
});
document.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.id === 'ip-form') pedir('conectarIp', $('#ip').value); });
document.addEventListener('keydown', (e) => {
  if (!escucha) return;
  e.preventDefault();
  const campo = escucha; escucha = '';
  if (e.code === 'Escape' || !TECLA_VALIDA.test(e.code)) return pintar();
  const atajosDeJuego = ['atajoTeclas', 'atajoEditar', 'atajoVolver', 'atajoTerminar'];
  const usada = campo === 'cursor' ? atajosDeJuego.some((otro) => A()[otro] === e.code) : campo.startsWith('atajo') && perfil().cursor === e.code;
  if (usada) { nota = 'Esa tecla ya se usa en otro atajo.'; notaBuena = false; return pintar(); }
  if (campo === 'cursor') return guardar({ teclaMaestra: e.code });
  if (campo === 'atajoVolver' && !TECLA_GLOBAL.test(e.code)) { nota = 'Para volver al juego usa F1 a F24, Insert, Inicio, Fin, Re Pág o Av Pág.'; notaBuena = false; return pintar(); }
  if (atajosDeJuego.some((otro) => otro !== campo && A()[otro] === e.code)) { nota = 'Esa tecla ya se usa en otro atajo.'; notaBuena = false; return pintar(); }
  guardar({ [campo]: e.code });
}, true);

// La tecla maestra también puede ser un botón del mouse (menos el izquierdo, que es el que toca).
document.addEventListener('mousedown', (e) => {
  if (escucha !== 'cursor' || e.button === 0) return;
  e.preventDefault();
  escucha = '';
  guardar({ teclaMaestra: `Mouse${e.button}` });
}, true);

// El estado llega cada pocos segundos: solo se redibuja si cambió, para no pisar un clic a medias.
window.api.alCambiar((estado) => {
  const texto = JSON.stringify(estado);
  if (texto === ultima) return;
  E = estado;
  if (!quieto()) { ultima = texto; pintar(); } else pendientePintar = true;
});
window.api.pedir('estado').then((r) => { E = r.dato; pintar(); });
}
