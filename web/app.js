'use strict';
// Panel de Mobilador USB. Todo lo que hace pasa por window.api; aquí solo se dibuja y se recogen clics.
{
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SUBTITULOS = { jugar: 'Elige cómo controlar el juego y pulsa Jugar.', teclas: 'Decide quién convierte tus teclas y tu mouse en toques.', video: 'Imagen que llega del celular a la PC.',
  rendimiento: 'Menos retraso y menos calor en el celular.', audio: 'Sonido del juego en la PC.', atajos: 'Teclas rápidas durante la partida.', celulares: 'Elige tu celular o prepara uno nuevo.' };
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
const CONTROLES = [
  ['app', 'App de teclas', 'Con K2er o GG Mouse Pro: el celular recibe tu teclado y tu mouse.'],
  ['propio', 'Mapeo propio', 'Mobilador USB convierte tus teclas en toques, sin otra app.'],
  ['directo', 'Directo', 'El mouse toca la pantalla. Para menús y juegos sencillos.'],
];
const tarjetasControl = (activa) => `<div class="opciones" role="group" aria-label="Cómo controlas el juego">${CONTROLES.map(([v, t, d]) => `<button type="button" class="opcion" data-set="control" data-val="${v}" aria-pressed="${A().control === v}" ${activa ? 'disabled' : ''}><span class="titulo">${icono(DIBUJOS[v])}<span class="nombre">${t}</span></span><span class="ayuda">${d}</span></button>`).join('')}</div>`;

const TITULOS = { jugar: 'Jugar', teclas: 'Teclas y mouse', video: 'Video', rendimiento: 'Rendimiento', audio: 'Audio', atajos: 'Atajos', celulares: 'Celulares' };
const LENTAS = ['jugar', 'terminar', 'fondo', 'wifi', 'conectarIp', 'captura', 'elegir', 'activarMovil'];
let ultima = '';
let notaBuena = false, relojNota = 0; // los avisos de «hecho» se van solos; los de problema esperan a que los cierres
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
const tarjeta = (filas) => `<section class="tarjeta filas">${filas.join('')}</section>`;

// ---------- secciones ----------
const MODOS = [['frio', 'Menos calor'], ['medio', 'Equilibrado'], ['rapido', 'Menor latencia'], ['maximo', 'Máxima calidad']];

function jugar() {
  const d = elegido(), a = A(), b = E.bateria, activa = E.sesion.activa;
  if (!E.listo) return '<section class="tarjeta vacio"><h2>Falta scrcpy</h2><p>La instalación está incompleta. Vuelve a instalar Mobilador USB.</p></section>';
  if (!d && E.adb === false) return '<section class="tarjeta vacio"><h2>No se pudo buscar celulares</h2><p>El programa que habla con el celular (ADB) no arrancó. Puede que un antivirus lo esté bloqueando. Cierra otros programas de Android y vuelve a abrir Mobilador USB.</p></section>';
  if (!d) {
    const espera = E.dispositivos.find((x) => x.estado === 'permiso');
    if (espera) return `<section class="tarjeta vacio"><span class="pastilla espera">Falta un paso</span><h2>Acepta el permiso en tu celular</h2><p>En la pantalla del celular apareció «¿Permitir depuración USB?». Toca <strong>Permitir</strong>.</p></section>`;
    return `<section class="tarjeta vacio"><span class="pastilla"><i class="latido"></i>Buscando tu celular</span><h2>Conecta tu celular por USB</h2>
      <ol class="pasos"><li><div class="nombre">Activa la depuración USB</div><div class="ayuda">Está en las opciones de desarrollador del celular.</div></li><li><div class="nombre">Conecta el cable</div><div class="ayuda">Uno que transmita datos, no solo carga.</div></li><li><div class="nombre">Toca «Permitir»</div><div class="ayuda">Aparece en el celular al conectarlo.</div></li></ol>
      <button type="button" class="boton" data-tab="celulares">Ver la guía paso a paso</button></section>`;
  }
  const caliente = b && b.temp !== null && b.temp >= a.aviso;
  const datos = [['FPS', activa ? (E.sesion.fps ?? '…') : '–'], ['Temperatura', b && b.temp !== null ? `${b.temp} °C` : '–', caliente], ['Batería', b && b.nivel !== null ? `${b.nivel} %` : '–'], ['Conexión', d.wifi ? 'Wi-Fi' : 'USB']];
  const resumen = [`${a.tam === '0' ? 'Resolución original' : `${a.tam} px`}`, `${a.fps} FPS`, `${{ h264: 'H.264', h265: 'H.265', av1: 'AV1' }[a.codec]} a ${a.bitrate} Mbps`, a.audio ? (a.duplicar ? 'sonido en PC y celular' : 'sonido en la PC') : 'sin sonido', a.pantallaOff ? 'pantalla del celular apagada' : 'pantalla del celular encendida'];
  const modoAhora = E.sesion.propio ? 'propio' : a.control;
  const pista = { app: 'Abre y activa K2er o GG Mouse Pro en el celular antes de jugar.', propio: `En la partida, el botón «Teclas» (o ${esc(nombreTecla(a.atajoEditar))}) abre el editor encima del juego.`, directo: 'No hay teclas que configurar.' }[a.control];
  const mando = [['atras', 'Atrás'], ['inicio', 'Inicio'], ['recientes', 'Recientes'], ['bajar', 'Bajar volumen'], ['subir', 'Subir volumen'], ['captura', 'Captura de pantalla']];
  const ocupadaJugar = ocupada === 'jugar' || ocupada === 'terminar';
  return `<section class="tarjeta equipo">
    <div class="quien">${icono(DIBUJOS.celular)}<div class="texto"><div class="grande">${esc(d.nombre)}</div><div class="ayuda">Android ${esc(d.android || '?')}${d.ancho ? `, ${d.ancho} × ${d.alto}` : ''}</div></div><button type="button" class="enlace" data-carpeta="pictures">Capturas</button><button type="button" class="enlace" data-carpeta="videos">Grabaciones</button><span class="pastilla ${activa ? 'viva' : 'lista'}">${activa ? `Jugando con ${{ app: 'app de teclas', propio: 'mapeo propio', directo: 'control directo' }[modoAhora]}` : 'Listo para jugar'}</span></div>
    <div class="tablero"><div class="datos">${datos.map(([t, v, alerta]) => `<div><div class="ayuda">${t}</div><div class="cifra${alerta ? ' alerta' : ''}">${esc(v)}</div></div>`).join('')}</div>
    <div class="mando" role="group" aria-label="Botones del celular">${mando.map(([o, t]) => `<button type="button" class="redondo" data-accion="${o}" title="${t}" aria-label="${t}">${icono(DIBUJOS[o])}</button>`).join('')}</div></div>
  </section>
  <section class="bloque"><h2>Cómo quieres controlar el juego</h2>${tarjetasControl(false)}
    <p class="ayuda">${pista} ${a.control === 'directo' ? '' : '<button type="button" class="enlace" data-tab="teclas">Configurar</button>'}</p></section>
  <section class="bloque"><h2>Calidad</h2>
    <div class="seg ancho" role="group" aria-label="Calidad">${MODOS.map(([m, t]) => `<button type="button" data-modo="${m}" aria-pressed="${E.modo === m}" ${activa ? 'disabled' : ''}>${t}</button>`).join('')}</div>
    <p class="ayuda">${resumen.join(' · ')}${E.modo ? '' : ' (personalizada)'}. <button type="button" class="enlace" data-tab="video">Ajustar</button></p></section>
  <section class="tarjeta accion">
    <div class="fila suelta"><div class="texto"><div class="nombre">Grabar esta partida</div><div class="ayuda">${activa ? 'Los cambios se aplican en la próxima partida.' : 'Se guarda en Videos, carpeta Mobilador USB.'}</div></div>${sw('grabar', 'Grabar esta partida')}</div>
    <div class="botones">${activa && E.sesion.propio ? `<button type="button" class="boton" data-volver>Volver al juego (${esc(nombreTecla(a.atajoVolver))})</button>` : ''}
    <button type="button" class="jugar${activa ? ' activa' : ''}" data-jugar ${ocupadaJugar ? 'disabled' : ''}>${activa ? 'Terminar' : ocupada === 'jugar' ? 'Conectando…' : 'Jugar'}</button></div>
  </section>`;
}

function teclas() {
  const a = A();
  const cabeza = `<section class="bloque">${tarjetasControl(false)}</section>` + tarjeta([
    fSw('mando', 'Mando conectado a la PC', 'El celular lo detecta como un mando real. El juego debe ser compatible.'),
  ]);
  if (a.control === 'app') {
    const apps = E.apps.length ? E.apps.map((x) => x.propia
      ? `<div class="fila"><div class="texto"><div class="nombre">${esc(x.nombre)}</div><div class="ayuda">Instalada en el celular. Actívala aquí cada vez que el celular se reinicie.</div></div><button type="button" class="boton primario" data-activar-movil ${ocupada === 'activarMovil' ? 'disabled' : ''}>${ocupada === 'activarMovil' ? 'Activando…' : 'Activar en el celular'}</button><button type="button" class="boton" data-app="${x.id}">Abrir</button></div>`
      : `<div class="fila"><div class="texto"><div class="nombre">${esc(x.nombre)}</div><div class="ayuda">Instalada en el celular</div></div><button type="button" class="boton" data-app="${x.id}">Abrir en el celular</button></div>`).join('')
      : `<div class="fila"><div class="texto"><div class="nombre">No se encontró ninguna app de teclas</div><div class="ayuda">Instala en el celular Mobilador USB para Android, K2er o GG Mouse Pro y vuelve a buscar.</div></div></div>`;
    return `${cabeza}<section class="tarjeta filas">${apps}<div class="fila"><div class="texto ayuda">K2er y GG Mouse Pro se activan con su propio activador. Después pulsa Jugar y asigna las teclas dentro de la app. Durante la partida, ${MOD_SCRCPY[a.modScrcpy]} suelta el mouse.</div><button type="button" class="boton" data-buscar>Buscar de nuevo</button></div></section>${riesgo()}`;
  }
  if (a.control === 'directo') return cabeza;
  // Con mapeo propio, una app de teclas abierta en el celular mapearía a la vez.
  const abiertas = E.apps.filter((x) => x.abierta);
  const choque = abiertas.length ? `<section class="tarjeta filas">${abiertas.map((x) => `<div class="fila"><div class="texto"><div class="nombre alerta">${esc(x.nombre)} está abierta en el celular</div><div class="ayuda">También convierte teclas en toques. Con las dos a la vez, el joystick y los botones se vuelven locos.</div></div><button type="button" class="boton" data-cerrar-app="${x.id}">Cerrarla en el celular</button></div>`).join('')}</section>` : '';
  return cabeza + choque + editor() + riesgo();
}
const riesgo = () => '<p class="ayuda nota">Algunos juegos, como Free Fire, pueden suspender cuentas por jugar con teclado y mouse. Pruébalo primero con una cuenta secundaria.</p>';

// Botón que espera la siguiente tecla que pulses: sirve para los atajos y para la tecla del cursor.
function capturar(campo, titulo) {
  const valor = campo === 'cursor' ? perfil().cursor : A()[campo];
  return `<button type="button" class="boton capta" data-escucha="${campo}" aria-pressed="${escucha === campo}">${titulo}: ${escucha === campo ? 'pulsa una tecla…' : esc(nombreTecla(valor))}</button>`;
}

// El editor de teclas es el mismo que usa la capa del juego; aquí cada cambio se guarda al momento.
const editorTeclas = new EditorTeclas({
  leer: () => (E ? perfil() : null),
  escribir: (nuevo) => { const perfiles = structuredClone(A().perfiles); perfiles[A().perfil] = nuevo; guardar({ perfiles }); },
});

function editor() {
  const p = perfil(), a = A(), d = elegido();
  const proporcion = d && d.ancho ? `${Math.max(d.ancho, d.alto)} / ${Math.min(d.ancho, d.alto)}` : '20 / 9';
  return `<section class="tarjeta barra">
    <label for="perfil">Perfil</label><select id="perfil" data-perfil>${a.perfiles.map((x, i) => `<option value="${i}" ${i === a.perfil ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>
    <input type="text" maxlength="40" aria-label="Nombre del perfil" value="${esc(p.nombre)}" data-nombre-perfil>
    <button type="button" class="boton" data-perfil-nuevo>Nuevo</button><button type="button" class="boton" data-perfil-copia>Duplicar</button><button type="button" class="boton" data-perfil-quita ${a.perfiles.length < 2 ? 'disabled' : ''}>Eliminar</button>
  </section>
  <div class="dos">
  <section class="tarjeta ancha">
    <div class="escena" id="escena" data-proporcion="${proporcion}">${fondo ? `<img src="${fondo}" alt="">` : ''}</div>
    <div class="acciones"><button type="button" class="boton" data-anadir="toque">Añadir botón</button><button type="button" class="boton" data-anadir="macro">Añadir macro</button><button type="button" class="boton" data-fondo ${ocupada === 'fondo' ? 'disabled' : ''}>${ocupada === 'fondo' ? 'Capturando…' : 'Usar la pantalla del celular'}</button></div>
    <p class="ayuda">Durante la partida, ${esc(nombreTecla(a.atajoEditar))} abre este mismo editor encima del juego, en vivo. Aquí puedes prepararlo sobre una captura.</p>
    <div class="filas borde">${fSw('verTeclas', 'Mostrar las teclas sobre el juego', `${esc(nombreTecla(a.atajoTeclas))} las muestra u oculta durante la partida. Los atajos se cambian en Atajos.`)}${fRango('opacidad', 'Opacidad de las teclas', 'Más baja, más transparentes sobre el juego. Al pulsarlas se iluminan.', 10, 100, 5, ' %')}${fSeg('ventana', 'Ventana del juego', 'F11 cambia a pantalla completa durante la partida.', [['normal', 'Ventana'], ['completa', 'Pantalla completa']])}${a.ventana === 'completa' ? '' : fRango('juegoPct', 'Tamaño de la ventana', 'Porcentaje de la pantalla. También se cambia con los botones de la barra del juego, y la ventana se mueve arrastrando esa barra.', 30, 100, 5, ' %') + fSw('ventanaViva', 'Mover y cambiar el tamaño al instante', 'La ventana del juego sigue a la barra sin cortes. Apágalo solo si la ventana se descoloca: entonces el video se reabre en cada cambio.')}</div>
  </section>
  <section class="tarjeta lado" id="panel-tecla"></section></div>`;
}

const video = () => tarjeta([
  fSeg('tam', 'Resolución', 'Lado largo de la imagen, en píxeles.', [['800', '800'], ['1024', '1024'], ['1280', '1280'], ['1600', '1600'], ['1920', '1920'], ['0', 'Original']]),
  fSeg('fps', 'FPS máximos', 'El celular debe soportar los valores altos.', [['30', '30'], ['45', '45'], ['60', '60'], ['90', '90'], ['120', '120']]),
  fSeg('codec', 'Códec', 'H.264 responde más rápido. H.265 da mejor imagen. AV1 solo en celulares recientes.', [['h264', 'H.264'], ['h265', 'H.265'], ['av1', 'AV1']]),
  fRango('bitrate', 'Calidad de imagen', 'Más Mbps, menos imagen borrosa.', 2, 30, 1, ' Mbps'),
  ...(A().control === 'propio' ? [] : [
    fSeg('ajuste', 'Ajuste a la ventana', 'Cómo se acomoda al cambiar el tamaño.', [['letterbox', 'Proporcional'], ['stretched', 'Estirar']]),
    fSeg('ventana', 'Ventana del juego', '', [['normal', 'Normal'], ['sinbordes', 'Sin bordes'], ['completa', 'Pantalla completa']]),
    fSw('encima', 'Siempre encima', 'Mantiene el juego sobre otras ventanas.')]),
]);
const rendimiento = () => tarjeta([
  fSeg('espera', 'Espera de video', 'En 0 tienes la menor latencia. Súbela solo si hay saltos.', [['0', '0 ms'], ['20', '20 ms'], ['50', '50 ms']]),
  fSw('gpu', 'Usar la gráfica de la PC', 'Descarga al procesador al mostrar el video.'),
  fSw('pantallaOff', 'Apagar la pantalla del celular', 'El juego sigue en la PC y el celular se calienta menos.'),
  fSw('despierto', 'Evitar que el celular se duerma', 'Funciona con el cable conectado.'),
  fRango('aviso', 'Avisar por temperatura', 'Temperatura de la batería.', 38, 48, 1, ' °C'),
  fSw('auto', 'Pasar a «Menos calor» si se calienta', 'El video se corta un momento al cambiar.'),
]);
const audio = () => tarjeta([
  fSw('audio', 'Sonido del juego en la PC', 'Requiere Android 11 o superior.'),
  ...(A().audio ? [
    fSw('duplicar', 'Que suene también en el celular', 'Requiere Android 13.'),
    fSeg('acodec', 'Códec', 'Opus es el recomendado para jugar.', [['opus', 'Opus'], ['aac', 'AAC'], ['flac', 'FLAC'], ['raw', 'Sin comprimir']]),
    ...(['opus', 'aac'].includes(A().acodec) ? [fSeg('abitrate', 'Calidad de sonido', 'En kbps.', [['64', '64'], ['128', '128'], ['192', '192'], ['256', '256']])] : []),
    fRango('aespera', 'Espera de audio', 'Menos es más inmediato. Súbela si el sonido se corta.', 20, 200, 10, ' ms')] : []),
]);

// Teclas del juego del perfil actual que chocan con un atajo.
function choque(tecla) {
  const k = perfil().teclas.find((x) => [x.tecla, x.arriba, x.abajo, x.izquierda, x.derecha].includes(tecla));
  return k ? `<span class="alerta">También es la tecla de «${esc(k.nombre)}» en este perfil: el atajo gana.</span>` : '';
}
function atajos() {
  const a = A(), p = perfil();
  return `<section class="tarjeta filas">
    <div class="fila"><div class="texto"><div class="nombre">Con mapeo propio</div><div class="ayuda">Pulsa un botón y luego la tecla nueva. Esc cancela.</div></div></div>
    ${fila('Activar o soltar la mira', `La partida empieza con el cursor libre, para tocar menús. Esta tecla pasa a apuntar con el mouse y vuelve. Se guarda en el perfil «${esc(p.nombre)}».`, capturar('cursor', 'Tecla'))}
    ${fila('Mostrar u ocultar las teclas', choque(a.atajoTeclas), capturar('atajoTeclas', 'Tecla'))}
    ${fila('Editar las teclas sobre el juego', `Abre el editor en vivo. Púlsala otra vez para guardar. ${choque(a.atajoEditar)}`, capturar('atajoEditar', 'Tecla'))}
    ${fila('Volver al juego', `Funciona desde cualquier ventana. Admite F1 a F24, Insert, Inicio, Fin, Re Pág y Av Pág. ${choque(a.atajoVolver)}`, capturar('atajoVolver', 'Tecla'))}
    ${fila('Terminar la partida', choque(a.atajoTerminar), capturar('atajoTerminar', 'Tecla'))}
  </section>
  <section class="tarjeta filas">
    <div class="fila"><div class="texto"><div class="nombre">Con app de teclas o control directo</div><div class="ayuda">Estos modos usan los atajos de scrcpy.</div></div></div>
    ${fSeg('modScrcpy', 'Soltar o capturar el cursor', 'Púlsala sola. Con F cambia a pantalla completa y con Q cierra el juego.', Object.entries(MOD_SCRCPY))}
  </section>
  <div><button type="button" class="boton" data-atajos-base>Restablecer atajos</button></div>`;
}

const PASOS = [['Activa las opciones ocultas', 'En Ajustes, entra en «Acerca del teléfono» y toca siete veces «Número de compilación».'], ['Enciende la depuración USB', 'Está en «Opciones de desarrollador». En Xiaomi, activa también «Depuración USB (ajustes de seguridad)» y reinicia.'], ['Conecta el cable', 'Usa un cable que transmita datos, no solo carga.'], ['Acepta el permiso', 'Toca «Permitir» en el celular. Hazlo solo en tu propia PC.']];
function celulares() {
  const lista = E.dispositivos.map((d) => {
    const usado = d.serial === E.elegido;
    const texto = d.estado === 'listo' ? `Android ${esc(d.android || '?')}${d.ancho ? `, ${d.ancho} × ${d.alto}` : ''}, por ${d.wifi ? 'Wi-Fi' : 'USB'}` : d.estado === 'permiso' ? 'Toca «Permitir» en la pantalla del celular.' : 'Sin conexión. Vuelve a conectar el cable.';
    const botones = d.estado !== 'listo' ? '' : `${d.wifi ? `<button type="button" class="boton" data-desconectar="${esc(d.serial)}">Desconectar</button>` : `<button type="button" class="boton" data-wifi="${esc(d.serial)}" ${ocupada === 'wifi' ? 'disabled' : ''}>${ocupada === 'wifi' ? 'Conectando…' : 'Pasar a Wi-Fi'}</button>`}<button type="button" class="boton" data-elegir="${esc(d.serial)}" aria-pressed="${usado}">${usado ? 'En uso' : 'Usar'}</button>`;
    return `<div class="fila"><div class="texto"><div class="grande">${esc(d.nombre)}</div><div class="ayuda">${texto}</div></div><div class="acciones">${botones}</div></div>`;
  }).join('') || '<div class="fila"><div class="texto"><div class="nombre">No hay celulares conectados</div><div class="ayuda">Sigue los pasos de abajo.</div></div></div>';
  return `<section class="tarjeta filas">${lista}<form class="fila" id="ip-form"><div class="texto"><label for="ip">Conectar por Wi-Fi con la dirección del celular</label><input id="ip" type="text" inputmode="decimal" placeholder="192.168.1.20" autocomplete="off"></div><button type="submit" class="boton">Conectar</button></form></section>
  <section class="tarjeta"><h2>Preparar un celular nuevo</h2><ol class="pasos">${PASOS.map(([t, d]) => `<li><div class="nombre">${t}</div><div class="ayuda">${d}</div></li>`).join('')}</ol></section>
  <p class="ayuda nota">Mobilador USB ${esc(E.version)}, desarrollado por luchodev. Funciona con scrcpy, de Genymobile y Romain Vimont. <button type="button" class="enlace" data-licencias>Ver licencias</button></p>`;
}
const SECCIONES = { jugar, teclas, video, rendimiento, audio, atajos, celulares };

// ---------- dibujo ----------
function pintar() {
  if (!E) return;
  document.querySelectorAll('nav button').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'));
  $('#titulo').textContent = TITULOS[tab];
  $('#subtitulo').textContent = SUBTITULOS[tab];
  const texto = nota || E.aviso;
  $('#aviso').hidden = !texto; $('#aviso-texto').textContent = texto;
  $('#aviso').classList.toggle('hecho', !!nota && notaBuena);
  const d = elegido();
  const espera = !d && E.dispositivos.some((x) => x.estado === 'permiso');
  $('#pie').innerHTML = `<i class="punto ${d ? (E.sesion.activa ? 'vivo' : 'listo') : espera ? 'espera' : ''}"></i><div class="texto"><div class="nombre">${esc(d ? d.nombre : 'Sin celular')}</div><div class="ayuda">${d ? (E.sesion.activa ? 'Jugando' : `Listo por ${d.wifi ? 'Wi-Fi' : 'USB'}`) : espera ? 'Falta aceptar el permiso' : 'Conéctalo por USB'}</div></div>`;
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
  else if (d.anadir) editorTeclas.anadir(d.anadir);
  else if ('fondo' in d) pedir('fondo').then((img) => { if (img) { fondo = img; pintar(); } });
  else if ('atajosBase' in d) cambiarPerfiles((p) => { p[A().perfil].cursor = 'AltLeft'; }).then(() => guardar({ atajoTeclas: 'F1', atajoEditar: 'F2', atajoVolver: 'F8', atajoTerminar: 'F10', modScrcpy: 'lalt,lsuper' }));
  else if ('perfilNuevo' in d) { editorTeclas.sel = 0; cambiarPerfiles((p) => p.push({ nombre: `Perfil ${p.length + 1}`, cursor: 'AltLeft', teclas: [] }) - 1); }
  else if ('perfilCopia' in d) cambiarPerfiles((p) => p.push({ ...structuredClone(p[A().perfil]), nombre: `${p[A().perfil].nombre} copia`.slice(0, 40) }) - 1);
  else if ('perfilQuita' in d) { editorTeclas.sel = 0; cambiarPerfiles((p) => { p.splice(A().perfil, 1); return 0; }); }
});
document.addEventListener('input', (e) => {
  const i = e.target;
  if (i.type === 'range' && i.dataset.set) i.nextElementSibling.textContent = i.value + i.nextElementSibling.textContent.replace(/^[\d.]+/, '');
});
document.addEventListener('change', (e) => {
  const i = e.target, d = i.dataset;
  if (d.set) guardar({ [d.set]: Number(i.value) });
  else if ('perfil' in d) { editorTeclas.sel = 0; guardar({ perfil: Number(i.value) }); }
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
  if (campo === 'cursor') return cambiarPerfiles((p) => { p[A().perfil].cursor = e.code; });
  if (campo === 'atajoVolver' && !TECLA_GLOBAL.test(e.code)) { nota = 'Para volver al juego usa F1 a F24, Insert, Inicio, Fin, Re Pág o Av Pág.'; notaBuena = false; return pintar(); }
  if (atajosDeJuego.some((otro) => otro !== campo && A()[otro] === e.code)) { nota = 'Esa tecla ya se usa en otro atajo.'; notaBuena = false; return pintar(); }
  guardar({ [campo]: e.code });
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
