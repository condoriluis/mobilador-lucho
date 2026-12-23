'use strict';
// Panel de Mobilador USB. Todo lo que hace pasa por window.api; aquí solo se dibuja y se recogen clics.
{
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TITULOS = { jugar: 'Jugar', teclas: 'Teclas y mouse', video: 'Video', rendimiento: 'Rendimiento', audio: 'Audio', atajos: 'Atajos', celulares: 'Celulares' };
const LENTAS = ['jugar', 'terminar', 'fondo', 'wifi', 'conectarIp', 'captura', 'elegir'];
let ultima = '';
let E = null, tab = 'jugar', fondo = '', escucha = '', nota = '', ocupada = '';

async function pedir(orden, dato) {
  if (LENTAS.includes(orden)) { ocupada = orden; pintar(); }
  const r = await window.api.pedir(orden, dato);
  ocupada = '';
  if (r.error) nota = r.error;
  else if (r.dato && r.dato.ajustes) { E = r.dato; nota = ''; }
  else if (typeof r.dato === 'string' && !r.dato.startsWith('data:')) nota = r.dato;
  pintar();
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
const CONTROL = { app: 'App de teclas', propio: 'Mapeo propio', directo: 'Directo' };

function jugar() {
  const d = elegido(), a = A(), b = E.bateria, activa = E.sesion.activa;
  if (!E.listo) return '<section class="tarjeta vacio"><h2>Falta scrcpy</h2><p>La instalación está incompleta. Vuelve a instalar Mobilador USB.</p></section>';
  if (!d && E.adb === false) return '<section class="tarjeta vacio"><h2>No se pudo buscar celulares</h2><p>El programa que habla con el celular (ADB) no arrancó. Puede que un antivirus lo esté bloqueando. Cierra otros programas de Android y vuelve a abrir Mobilador USB.</p></section>';
  if (!d) {
    const espera = E.dispositivos.find((x) => x.estado === 'permiso');
    return `<section class="tarjeta vacio"><h2>${espera ? 'Acepta el permiso en tu celular' : 'Conecta tu celular'}</h2><p>${espera ? 'En la pantalla del celular, toca «Permitir» en el aviso de depuración USB.' : 'Usa un cable USB que transmita datos y activa la depuración USB.'}</p><button type="button" class="boton" data-tab="celulares">Ver cómo prepararlo</button></section>`;
  }
  const caliente = b && b.temp !== null && b.temp >= a.aviso;
  const datos = [['FPS recibidos', activa ? (E.sesion.fps ?? 'Midiendo') : 'Sin iniciar'], ['Temperatura', b && b.temp !== null ? `${b.temp} °C` : 'Sin dato', caliente], ['Batería', b && b.nivel !== null ? `${b.nivel} %` : 'Sin dato'], ['Conexión', d.wifi ? 'Wi-Fi' : 'USB']];
  const resumen = [['Imagen', `${a.tam === '0' ? 'Original' : `${a.tam} px`}, ${a.fps} FPS`], ['Códec', `${{ h264: 'H.264', h265: 'H.265', av1: 'AV1' }[a.codec]}, ${a.bitrate} Mbps`], ['Sonido', a.audio ? (a.duplicar ? 'PC y celular' : 'Solo PC') : 'Apagado'], ['Control', CONTROL[a.control] + (a.mando ? ' y mando' : '')], ['Pantalla del celular', a.pantallaOff ? 'Apagada' : 'Encendida']];
  return `<div class="dos">
  <section class="tarjeta ancha">
    <div class="equipo"><div class="grande">${esc(d.nombre)}</div><div class="ayuda">Android ${esc(d.android || '?')}${d.ancho ? `, ${d.ancho} × ${d.alto}` : ''}. ${activa ? `Jugando con ${E.sesion.propio ? 'mapeo propio' : a.control === 'app' ? 'app de teclas' : 'control directo'}: el juego está en su propia ventana.` : 'Listo para jugar.'}</div></div>
    <div class="datos">${datos.map(([t, v, alerta]) => `<div><div class="ayuda">${t}</div><div class="cifra${alerta ? ' alerta' : ''}">${esc(v)}</div></div>`).join('')}</div>
    <div class="acciones">${[['captura', 'Captura'], ['atras', 'Atrás'], ['inicio', 'Inicio'], ['recientes', 'Recientes'], ['bajar', 'Volumen −'], ['subir', 'Volumen +']].map(([o, t]) => `<button type="button" class="boton" data-accion="${o}">${t}</button>`).join('')}<button type="button" class="boton" data-carpeta="pictures">Abrir capturas</button><button type="button" class="boton" data-carpeta="videos">Abrir grabaciones</button></div>
  </section>
  <section class="tarjeta lado">
    <h2>Modo</h2>
    <div class="modos">${MODOS.map(([m, t]) => `<button type="button" class="boton" data-modo="${m}" aria-pressed="${E.modo === m}" ${activa ? 'disabled' : ''}>${t}</button>`).join('')}</div>
    <dl>${resumen.map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <div class="fila suelta"><div class="nombre">Grabar esta partida</div>${sw('grabar', 'Grabar esta partida')}</div>
    <button type="button" class="jugar${activa ? ' activa' : ''}" data-jugar ${ocupada === 'jugar' || ocupada === 'terminar' ? 'disabled' : ''}>${activa ? 'Terminar' : ocupada === 'jugar' ? 'Conectando…' : 'Jugar'}</button>
    ${activa && E.sesion.propio ? `<button type="button" class="boton" data-volver>Volver al juego (${esc(nombreTecla(a.atajoVolver))})</button>` : ''}
    ${activa ? '<p class="ayuda">Los cambios de video, audio y rendimiento se aplican en la próxima partida.</p>' : ''}
  </section></div>`;
}

function teclas() {
  const a = A();
  const cabeza = tarjeta([
    fSeg('control', 'Cómo controlas el juego', { app: 'El celular detecta un teclado y un mouse reales. Las teclas se asignan en K2er o GG Mouse Pro.', propio: 'Mobilador USB convierte tus teclas y tu mouse en toques. No necesita otra app.', directo: 'El mouse toca la pantalla y el teclado escribe. Sirve para menús y juegos sencillos.' }[a.control], Object.entries(CONTROL)),
    fSw('mando', 'Mando conectado a la PC', 'El celular lo detecta como un mando real. El juego debe ser compatible.'),
  ]);
  if (a.control === 'app') {
    const apps = E.apps.length ? E.apps.map((x) => `<div class="fila"><div class="texto"><div class="nombre">${esc(x.nombre)}</div><div class="ayuda">Instalada en el celular</div></div><button type="button" class="boton" data-app="${x.id}">Abrir en el celular</button></div>`).join('')
      : `<div class="fila"><div class="texto"><div class="nombre">No se encontró K2er ni GG Mouse Pro</div><div class="ayuda">Instala una de las dos en el celular y vuelve a buscar.</div></div></div>`;
    return `${cabeza}<section class="tarjeta filas">${apps}<div class="fila"><div class="texto ayuda">Actívala con su propio activador. Después pulsa Jugar y asigna las teclas dentro de esa app. Durante la partida, ${MOD_SCRCPY[a.modScrcpy]} suelta el mouse.</div><button type="button" class="boton" data-buscar>Buscar de nuevo</button></div></section>${riesgo()}`;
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
    <div class="filas borde">${fSw('verTeclas', 'Mostrar las teclas sobre el juego', `${esc(nombreTecla(a.atajoTeclas))} las muestra u oculta durante la partida. Los atajos se cambian en Atajos.`)}${fRango('opacidad', 'Opacidad de las teclas', 'Más baja, más transparentes sobre el juego. Al pulsarlas se iluminan.', 10, 100, 5, ' %')}${fSeg('ventana', 'Ventana del juego', 'F11 cambia a pantalla completa durante la partida.', [['normal', 'Ventana'], ['completa', 'Pantalla completa']])}${a.ventana === 'completa' ? '' : fRango('juegoPct', 'Tamaño de la ventana', 'Porcentaje de la pantalla. También se cambia con los botones de la barra del juego, y la ventana se mueve arrastrando esa barra.', 30, 100, 5, ' %')}</div>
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
  const texto = nota || E.aviso;
  $('#aviso').hidden = !texto; $('#aviso').textContent = texto;
  const d = elegido();
  $('#pie').innerHTML = `<div class="nombre">${esc(d ? d.nombre : 'Sin celular')}</div><div class="ayuda">${d ? (E.sesion.activa ? 'Jugando' : `Listo por ${d.wifi ? 'Wi-Fi' : 'USB'}`) : 'Conecta uno por USB'}</div>`;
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
const quieto = () => editorTeclas.ocupado || escucha || (document.activeElement && ['INPUT', 'SELECT'].includes(document.activeElement.tagName));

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
  else if (d.accion) pedir(d.accion === 'captura' ? 'captura' : 'tecla', d.accion);
  else if (d.carpeta) pedir('carpeta', d.carpeta);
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
  if (usada) { nota = 'Esa tecla ya se usa en otro atajo.'; return pintar(); }
  if (campo === 'cursor') return cambiarPerfiles((p) => { p[A().perfil].cursor = e.code; });
  if (campo === 'atajoVolver' && !TECLA_GLOBAL.test(e.code)) { nota = 'Para volver al juego usa F1 a F24, Insert, Inicio, Fin, Re Pág o Av Pág.'; return pintar(); }
  if (atajosDeJuego.some((otro) => otro !== campo && A()[otro] === e.code)) { nota = 'Esa tecla ya se usa en otro atajo.'; return pintar(); }
  guardar({ [campo]: e.code });
}, true);

// El estado llega cada pocos segundos: solo se redibuja si cambió, para no pisar un clic a medias.
window.api.alCambiar((estado) => {
  const texto = JSON.stringify(estado);
  if (texto === ultima) return;
  E = estado;
  if (!quieto()) { ultima = texto; pintar(); }
});
window.api.pedir('estado').then((r) => { E = r.dato; pintar(); });
}
