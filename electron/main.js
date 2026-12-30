'use strict';
// Mobilador USB, de luchodev: panel de control para jugar en la PC los juegos de un celular Android. Usa scrcpy y ADB por dentro.
const { app, BrowserWindow, ipcMain, clipboard, shell, dialog, utilityProcess, Menu, screen, globalShortcut } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { spawn, execFile } = require('node:child_process');
const { sanear, ponerAlDia, MODOS, modoActual, CENTRADA } = require('./ajustes');
const { crearAdb, ipValida, SERIAL } = require('./adb');
const { argumentos, leerFps, fpsBajos, explicarFps, explicar, encajar, lineaCmd } = require('./scrcpy');
const { abrirControl } = require('./control');
const { lineasDePerfil, rutaMotor } = require('./motor');
const lector = require('./lector');
const nativa = require('./ventana-nativa');
const paquete = require('../package.json');

// Los ajustes siguen en la carpeta de siempre, aunque la app haya cambiado de nombre.
app.setPath('userData', path.join(app.getPath('appData'), 'luchodev'));

const carpeta = app.isPackaged ? path.join(process.resourcesPath, 'scrcpy') : path.join(__dirname, '..', 'vendor', 'scrcpy');
const binario = (n) => path.join(carpeta, process.platform === 'win32' ? `${n}.exe` : n);
const adb = crearAdb(binario('adb'));
const web = (archivo) => path.join(__dirname, '..', 'web', archivo);

let ventana = null;
let capa = null; // ventana transparente que recoge teclado y mouse sobre el juego
let ajustes = sanear({});
let archivoAjustes = '';
const fichas = new Map(); // datos de cada celular, por número de serie
const sesion = { numero: 0, modo: 'app', mando: false, activa: false, perfilPasado: '', proceso: null, control: null, ventana: null, celular: null, fps: null, serial: '', pedida: false, enfriada: false, muestras: [], fpsMirado: false, saltados: 0, textura: false, tamano: null, caja: null };
const estado = { dispositivos: [], bateria: null, apps: [], aviso: '', adb: true, listo: fs.existsSync(binario('scrcpy')) };

// ---------- ajustes ----------
function cargarAjustes() {
  archivoAjustes = path.join(app.getPath('userData'), 'ajustes.json');
  try { ajustes = sanear(ponerAlDia(JSON.parse(fs.readFileSync(archivoAjustes, 'utf8')))); } catch { ajustes = sanear({}); }
}
function guardarAjustes() {
  const temporal = `${archivoAjustes}.tmp`;
  try { fs.writeFileSync(temporal, JSON.stringify(ajustes)); fs.renameSync(temporal, archivoAjustes); } catch { /* sin disco: se sigue con lo que hay en memoria */ }
}

// ---------- estado que ve la interfaz ----------
function elegido() {
  const listos = estado.dispositivos.filter((d) => d.estado === 'listo');
  return listos.find((d) => d.serial === ajustes.serial) || listos[0] || null;
}
function foto() {
  const d = elegido();
  return { ...estado, ajustes, modo: modoActual(ajustes), elegido: d ? d.serial : '', version: paquete.version,
    sesion: { activa: sesion.activa, fps: sesion.fps, ping: sesion.ping, imagen: sesion.imagen, serial: sesion.serial, propio: !!sesion.control } };
}
function avisar() { if (ventana && !ventana.isDestroyed()) ventana.webContents.send('estado', foto()); }
function decir(texto) { estado.aviso = texto; avisar(); }

// ---------- vigilancia de celulares ----------
let vuelta = 0;
async function vigilar() {
  // Durante la partida se molesta al celular lo mínimo: la lista y la batería solo de vez en cuando.
  const ligera = sesion.activa && vuelta % 5 !== 0;
  if (!ligera) try {
    const lista = await adb.dispositivos();
    for (const d of lista) {
      if (d.estado === 'listo' && !fichas.has(d.serial)) { const ficha = await adb.info(d.serial).catch(() => null); if (ficha) fichas.set(d.serial, ficha); }
      const f = fichas.get(d.serial);
      if (f) Object.assign(d, { nombre: `${f.marca} ${f.modelo}`.trim() || d.modelo, android: f.android, sdk: f.sdk, ancho: f.ancho, alto: f.alto });
      d.nombre = d.nombre || d.modelo || d.serial;
    }
    for (const s of fichas.keys()) if (!lista.some((d) => d.serial === s && d.estado === 'listo')) fichas.delete(s);
    estado.dispositivos = lista; estado.adb = true;
    const d = elegido();
    if (d && (sesion.activa || vuelta % 2 === 0)) estado.bateria = await adb.bateria(d.serial).catch(() => null);
    if (!d) { estado.bateria = null; estado.apps = []; }
  } catch { estado.dispositivos = []; estado.adb = false; }
  if (sesion.activa) await cuidarSesion().catch(() => {});
  vuelta++;
  avisar();
  setTimeout(vigilar, sesion.activa ? 2000 : 3000);
}

async function cuidarSesion() {
  const t = estado.bateria?.temp;
  if (ajustes.auto && !sesion.enfriada && typeof t === 'number' && t >= ajustes.aviso && modoActual(ajustes) !== 'frio') {
    // Solo por esta partida, y sin tocar los FPS: se baja la resolución y los datos. Lo que elegiste no cambia.
    sesion.enfriada = true;
    decir(`El celular llegó a ${t} °C. Por esta partida se bajó la resolución del video; los FPS siguen igual.`);
    await terminar(); await jugar(true);
    return;
  }
  await mirarFps();
  if (vuelta % 2 === 0) { const partida = sesion.numero; adb.ping(sesion.serial).then((p) => { if (partida === sesion.numero) { sesion.ping = p; avisarDatos(); } }).catch(() => {}); }
  if (!sesion.control) return;
  if (!colocando) colocarVivo(); // scrcpy cambia su ventana por su cuenta al girar: se devuelve a su sitio
  // La orientación la dice scrcpy al instante (alCambiarImagen). Solo si aún no ha dicho nada se le pregunta al celular.
  if (sesion.textura || vuelta % 3) return;
  const tam = await adb.tamano(sesion.serial, sesion.celular).catch(() => null);
  if (tam && !sesion.textura) await girar(tam);
}
/**
 * La imagen que llega del celular cambió de forma. Es la única fuente fiable de la orientación: con ella se calculan
 * los toques. Si va atrasada, media pantalla queda fuera de alcance (la mira, o la S, que está abajo).
 */
function alCambiarImagen(ancho, alto) {
  sesion.imagen = Math.max(ancho, alto);
  if (!sesion.control || !sesion.tamano || ancho === alto) return;
  sesion.textura = true;
  const largo = Math.max(sesion.tamano.ancho, sesion.tamano.alto), corto = Math.min(sesion.tamano.ancho, sesion.tamano.alto);
  girar(ancho > alto ? { ancho: largo, alto: corto } : { ancho: corto, alto: largo });
  // scrcpy ajusta su ventana un poco después de girar: se recoloca enseguida, sin esperar a la siguiente vuelta.
  for (const ms of [60, 250, 700]) setTimeout(() => { if (sesion.control && !colocando) colocarVivo(); }, ms);
}

/** Si el video se queda mucho rato por debajo de lo pedido, averigua por qué (una vez por partida) y lo dice. */
async function mirarFps() {
  if (sesion.fps !== null) sesion.muestras = [...sesion.muestras, sesion.fps].slice(-10);
  if (sesion.fpsMirado || !fpsBajos(sesion.muestras, Number(ajustes.fps) || 60)) return;
  sesion.fpsMirado = true;
  const r = await adb.freno(sesion.serial).catch(() => null);
  if (r && sesion.activa) decir(explicarFps({ ...r, saltados: sesion.saltados, pantallaOff: ajustes.pantallaOff }));
}

// ---------- partida ----------
const PERMISO_TOQUES = 'Tu celular no deja simular toques. En Opciones de desarrollador activa Depuración USB (ajustes de seguridad) y reinicia el celular.';
function sello() {
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
function carpetaDe(tipo) {
  const c = path.join(app.getPath(tipo), 'Mobilador USB');
  fs.mkdirSync(c, { recursive: true });
  return c;
}
// scrcpy mide su ventana en píxeles reales; Electron, en puntos que dependen de la escala de Windows.
const aPixeles = (r) => (process.platform === 'win32' ? screen.dipToScreenRect(null, r) : r);

// Con mapeo propio el juego se ve como una sola ventana: arriba, una barra de título de Mobilador USB (parte de la
// capa) para moverla, cambiarle el tamaño o cerrarla; debajo, el video de scrcpy, sin bordes.
const MARCO = 34;
// Título propio de la ventana de scrcpy con mapeo propio: sirve para encontrarla y moverla. No se ve (va sin bordes).
const TITULO_JUEGO = 'Mobilador USB (juego)';
const entre = (v, min, max) => Math.min(Math.max(v, min), Math.max(min, max));

// A la derecha del juego flota una columna de botones y, al editar, el panel de controles entre los dos.
const HUECO = 8, COLUMNA = 44, ANCHO_PANEL = 260, ALTO_EDITOR = 600;
let puestaAqui = null; // dónde la puso la app: ese movimiento no es del usuario y no se guarda
let editorAbierto = false, ladoPuesto = 0, panelFuera = false;
/** Caja del video del juego (en puntos de pantalla) cuando el mapeo es propio. */
function cajaDelJuego(tam) {
  const movida = ajustes.juegoX !== CENTRADA && ajustes.juegoY !== CENTRADA;
  const pantalla = movida ? screen.getDisplayNearestPoint({ x: ajustes.juegoX, y: ajustes.juegoY })
    : screen.getDisplayMatching(ventana && !ventana.isDestroyed() ? ventana.getBounds() : screen.getPrimaryDisplay().bounds);
  // Para editar, el juego encoge lo que haga falta (también a pantalla completa) y el panel nunca lo tapa.
  const encoge = editorAbierto && ventanaMovil(), completa = ajustes.ventana === 'completa';
  ladoPuesto = 0; panelFuera = false;
  if (completa && !encoge) return { ...pantalla.bounds, completa: true };
  const zona = pantalla.workArea, pct = completa ? 1 : ajustes.juegoPct / 100, columna = HUECO + COLUMNA, panel = HUECO + ANCHO_PANEL;
  // La ventana es siempre horizontal, como el juego: si el celular está en vertical, su imagen sale centrada dentro.
  const largo = Math.max(tam.ancho, tam.alto), corto = Math.min(tam.ancho, tam.alto);
  let v = encajar({ width: Math.round((zona.width - columna) * pct), height: Math.round((zona.height - MARCO) * pct) }, largo, corto);
  if (encoge && v.width > zona.width - columna - panel) v = encajar({ width: zona.width - columna - panel, height: v.height }, largo, corto);
  panelFuera = editorAbierto && v.width + columna + panel <= zona.width;
  ladoPuesto = columna + (panelFuera ? panel : 0);
  const cx = movida ? ajustes.juegoX : zona.x + (zona.width - columna) / 2, cy = movida ? ajustes.juegoY : zona.y + (zona.height + MARCO) / 2;
  return { x: Math.round(entre(cx - v.width / 2, zona.x, zona.x + zona.width - v.width - ladoPuesto)), y: Math.round(entre(cy - v.height / 2, zona.y + MARCO, zona.y + zona.height - v.height)),
    width: v.width, height: v.height, completa: false };
}
/** Lugar de la capa: el video, la barra de título encima y lo que flota a la derecha (a pantalla completa, nada de eso). */
function lugarDeCapa(c) {
  if (c.completa) return limites(c);
  const l = { x: c.x, y: c.y - MARCO, width: c.width + ladoPuesto, height: c.height + MARCO };
  // Con un juego bajito el panel sigue hacia abajo para que quepan sus controles.
  if (panelFuera) { const zona = screen.getDisplayMatching(limites(c)).workArea; l.height = Math.max(l.height, Math.min(ALTO_EDITOR, zona.y + zona.height - l.y)); }
  return l;
}
const limites = (c) => ({ x: c.x, y: c.y, width: c.width, height: c.height });
/**
 * Dónde va la ventana de scrcpy. A pantalla completa no se usa el modo pantalla completa de scrcpy: con la capa
 * transparente encima, Windows cambia de forma de dibujar y los FPS pueden caer a la mitad. En su lugar es la misma
 * ventana sin bordes, agrandada; la capa pinta de negro lo que sobra. Nunca cubre el monitor exacto, porque eso ya
 * bastaría para que Windows la tratara como pantalla completa.
 */
function lugarDeVideo(c) {
  const v = encajar({ width: c.width, height: c.height }, sesion.tamano.ancho, sesion.tamano.alto);
  if (c.completa && v.width >= c.width && v.height >= c.height) v.height = c.height - 1;
  return { x: Math.round(c.x + (c.width - v.width) / 2), y: Math.round(c.y + (c.height - v.height) / 2), width: v.width, height: v.height };
}
const ventanaMovil = () => nativa.disponible() && (ajustes.ventanaViva || !!sesion.caja?.completa);
/** A pantalla completa el video va por encima de la barra de tareas mientras se juega; si no, es una ventana normal. */
function nivelDeVideo() {
  if (!sesion.ventana || enPausa) return;
  if (sesion.caja?.completa) nativa.encima(sesion.ventana); else nativa.subir(sesion.ventana);
  if (capa && !capa.isDestroyed()) capa.moveTop();
}

function lanzarScrcpy(args, opciones) {
  const programa = binario('scrcpy');
  if (process.platform !== 'win32') return spawn(programa, args, opciones);
  return spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', lineaCmd(programa, args)], { ...opciones, windowsHide: true, windowsVerbatimArguments: true });
}
/** Cierra scrcpy. En Windows cuelga de cmd, así que se cierra el árbol entero. */
function matar(proceso) {
  if (process.platform === 'win32' && proceso.pid) execFile('taskkill', ['/PID', String(proceso.pid), '/T', '/F'], { windowsHide: true }, () => {});
  else proceso.kill();
}

/** Abre la ventana de video de scrcpy para la partida en curso. */
function abrirVideo() {
  const d = sesion.celular, propio = !!sesion.control;
  const caja = sesion.caja;
  // Sin las funciones de Windows no se podría colocar la ventana: entonces sí, la pantalla completa de scrcpy.
  const suya = !!caja?.completa && !nativa.disponible();
  const rect = propio ? { ...aPixeles(suya ? limites(caja) : lugarDeVideo(caja)), completa: suya } : null;
  const nombre = ajustes.grabar ? `partida-${sello()}.mkv` : '';
  const entorno = { ...process.env, ADB: adb.ruta };
  // Con mapeo propio la ventana de scrcpy no debe quedarse con el teclado: lo recibe la capa de Mobilador USB.
  if (propio) entorno.SDL_WINDOW_ACTIVATE_WHEN_SHOWN = '0';
  // Al grabar se trabaja dentro de la carpeta de videos para pasar solo el nombre del archivo.
  sesion.ventana = null;
  // El modo de control es el que había al pulsar Jugar, aunque se cambie en el panel mientras conecta.
  const proceso = lanzarScrcpy(argumentos({ ...ajustes, ...(sesion.enfriada ? { tam: MODOS.frio.tam, bitrate: Math.min(MODOS.frio.bitrate, ajustes.bitrate) } : {}), control: sesion.modo, mando: sesion.mando }, { serial: d.serial, sdk: d.sdk, grabarEn: nombre, rect, titulo: propio ? TITULO_JUEGO : 'Mobilador USB' }), { cwd: nombre ? carpetaDe('videos') : carpeta, env: entorno });
  let salida = '';
  const leer = (trozo) => {
    salida = (salida + trozo).slice(-6000);
    for (const linea of String(trozo).split(/\r?\n/)) { const f = leerFps(linea); if (f !== null) { sesion.fps = f; if (f > 5 && medida.fps.length < 3600) medida.fps.push(f); avisarDatos(); sesion.saltados = Number(/\+(\d+) frames skipped/.exec(linea)?.[1] || 0); } const t = /Texture[^:]*: (\d+)x(\d+)/.exec(linea); if (t) alCambiarImagen(Number(t[1]), Number(t[2])); }
    // scrcpy lo dice en cuanto falla el primer clic o tecla: se avisa sin esperar al final de la partida.
    if (/INJECT_EVENTS|Injecting input events/i.test(String(trozo)) && estado.aviso !== PERMISO_TOQUES) decir(PERMISO_TOQUES);
  };
  proceso.stdout.on('data', leer); proceso.stderr.on('data', leer);
  const fin = (codigo) => {
    if (proceso !== sesion.proceso) return; // ya fue relevado por otro
    const pedido = proceso.pedidoCierre;
    soltar();
    if (!pedido && codigo) decir(explicar(salida)); else avisar();
  };
  proceso.on('error', () => fin(1));
  proceso.on('exit', fin);
  sesion.proceso = proceso;
  // Con un respiro: si se acaba de cerrar otro video, su ventana aún podría existir un instante.
  if (propio) setTimeout(() => buscarVentana(proceso), 400);
}

/** Espera a que aparezca la ventana de scrcpy y se queda con ella para poder moverla al instante. */
function buscarVentana(proceso, intento = 0) {
  if (sesion.proceso !== proceso || !ventanaMovil() || intento > 100) return;
  const v = nativa.buscar(TITULO_JUEGO);
  if (!v) return void setTimeout(() => buscarVentana(proceso, intento + 1), 150);
  sesion.ventana = v;
  if (sesion.caja) { nativa.colocar(v, aPixeles(lugarDeVideo(sesion.caja))); nivelDeVideo(); }
}
/** Coloca la ventana de scrcpy en la caja actual sin reabrir el video. false si no se puede (se reabrirá). */
function colocarVivo() {
  const c = sesion.caja;
  if (!sesion.ventana || !ventanaMovil() || !c) return false;
  if (nativa.colocar(sesion.ventana, aPixeles(lugarDeVideo(c)))) return true;
  sesion.ventana = null;
  if (sesion.proceso) setTimeout(() => { if (sesion.proceso && !sesion.ventana) buscarVentana(sesion.proceso); }, 400); // se perdió: se busca de nuevo
  return false;
}

/** Cierra el video y espera a que termine, sin dar por acabada la partida. */
function cerrarVideo() {
  return new Promise((ok) => {
    const p = sesion.proceso;
    sesion.proceso = null;
    if (!p) return ok();
    p.once('exit', () => ok());
    matar(p);
    setTimeout(ok, 3000);
  });
}

/**
 * El mouse leído directamente de Windows, en su propio proceso (ver raton.js). Solo está encendido mientras se apunta.
 * Si no arranca o se cae, la capa sigue con el movimiento normal de la ventana.
 */
let raton = null;
function ratonDirecto(si) {
  if (sesion.control?.motor) return alMotorDecir(`mira ${si ? 1 : 0}`);
  if (process.platform !== 'win32' || (!si && !raton)) return;
  if (!raton) {
    try { raton = utilityProcess.fork(path.join(__dirname, 'raton.js'), [], { serviceName: 'Mobilador USB (raton)' }); } catch { return; }
    const este = raton;
    raton.on('message', (m) => { if (capa && !capa.isDestroyed() && !enPausa) capa.webContents.send('juego', { raton: m }); });
    raton.on('exit', () => { if (raton === este) raton = null; if (capa && !capa.isDestroyed()) capa.webContents.send('juego', { raton: { listo: false } }); });
  }
  raton.postMessage({ activo: si });
}

/**
 * Con el motor nativo, las teclas y la cámara van de Windows al celular sin pasar por la interfaz: la capa solo dibuja y
 * dice cuándo se apunta. Sin él, todo sigue por la capa.
 */
const alMotorDecir = (...lineas) => { if (sesion.control && sesion.control.motor) sesion.control.motor(...lineas); };
function pasarPerfil() {
  if (!sesion.control || !sesion.control.motor || !sesion.tamano) return;
  const lineas = lineasDePerfil({ perfil: ajustes.perfiles[ajustes.perfil], tamano: sesion.tamano, envio: ajustes.envio, atajos: ['F11', ajustes.atajoTeclas, ajustes.atajoEditar, ajustes.atajoVolver, ajustes.atajoTerminar] });
  if (lineas.join() === sesion.perfilPasado) return; // la opacidad, por ejemplo, no le importa: no se levanta ningún dedo
  sesion.perfilPasado = lineas.join(); alMotorDecir(...lineas);
}
/** El motor escucha solo con el juego delante y sin editar. El mouse se lo pasa el lector, desde este mismo programa. */
function motorAtento() {
  const si = !!(sesion.control?.motor && capa && !capa.isDestroyed() && capa.isFocused() && !enPausa && !editorAbierto);
  const directo = lector.atender(path.dirname(rutaMotor(app)), si ? sesion.control.buzon : 0) && si && !!sesion.control.buzon;
  if (si) medida.directo = directo;
  alMotorDecir(`lector ${directo ? 1 : 0}`, `juego ${si ? 1 : 0}`);
}
function alMotor(que, dato) {
  if (que === 'medidas') medida.motor = dato;
  // Escritorio remoto o tableta: el mouse no da movimiento relativo, así que se usa el que ve la ventana.
  else if (que === 'absoluto' && capa && !capa.isDestroyed()) capa.webContents.send('juego', { porVentana: true });
}

/** FPS, ping, temperatura y batería para la capa del juego. Los FPS también le sirven para acompasar los toques. */
function avisarDatos() {
  if (!capa || capa.isDestroyed() || enPausa) return;
  const b = estado.bateria;
  alMotorDecir(...(sesion.fps ? [`fps ${sesion.fps}`] : []), 'medidas');
  capa.webContents.send('juego', { datos: { ver: ajustes.verDatos, fps: sesion.fps, ping: sesion.ping ?? null, temp: b?.temp ?? null, bateria: b?.nivel ?? null } });
}
/** Medidas de la partida: para saber qué falla con números, y no a ojo. Se copian desde Jugar. */
const { monitorEventLoopDelay } = require('node:perf_hooks');
const medida = { capa: null, atasco: 0, toques: 0, fps: [], pausas: null };
function medirDesdeCero() { Object.assign(medida, { capa: null, motor: null, atasco: 0, toques: 0, fps: [] }); medida.pausas?.disable(); medida.pausas = monitorEventLoopDelay({ resolution: 5 }); medida.pausas.enable(); }
function informe() {
  const c = medida.capa || {}, f = [...medida.fps].sort((a, b) => a - b), p = medida.pausas, ms = (n) => (n / 1e6).toFixed(0), d = elegido();
  return ['Mobilador USB ' + paquete.version, `Celular: ${d ? `${d.nombre}, Android ${d.android}, ${d.wifi ? 'Wi-Fi' : 'USB'}` : '-'}`, `Modo: ${ajustes.control}, ${ajustes.tam} px, ${ajustes.fps === '0' ? 'sin tope de' : ajustes.fps} FPS, pantalla ${ajustes.pantallaOff ? 'apagada' : 'encendida'}, ${ajustes.codec}, ${ajustes.bitrate} Mbps, ventana ${ajustes.ventana} ${ajustes.juegoPct} %`,
    `FPS: medio ${f[f.length >> 1] ?? '-'}, peor ${f[0] ?? '-'}, mejor ${f.at(-1) ?? '-'}, cuadros que la PC no mostró ${sesion.saltados}`,
    medida.motor ? `Motor nativo a ${ajustes.envio} Hz, receptor ${sesion.control?.propio ? 'propio' : 'de scrcpy'}, lectura ${medida.directo ? 'directa' : 'de fondo'}: ${medida.motor.avisos} avisos cada ${medida.motor.mitad} ms (95 % ${medida.motor.p95} ms), envíos cada ${medida.motor.ritmo50} ms (95 % ${medida.motor.ritmo95} ms), del aviso al envio ${medida.motor.envio50} ms (99 % ${medida.motor.envio99} ms), ${medida.motor.toques} toques, ${medida.motor.bordes} bordes, recorrido ${medida.motor.cuentas}, atasco ${medida.motor.atasco} bytes` : `Sin motor nativo. Mouse ${c.fuente || '-'}: ${c.avisos ?? 0} avisos cada ${c.mitad ?? '-'} ms (95 % ${c.p95 ?? '-'} ms). Toques: ${medida.toques}, atasco maximo ${medida.atasco} bytes`, `Pausas del programa: 99 % ${p ? ms(p.percentile(99)) : '-'} ms, peor ${p ? ms(p.max) : '-'} ms`, `Temperatura: ${estado.bateria?.temp ?? '-'}, ping ${sesion.ping ?? '-'}`].join('\n');
}
function avisarCapa() {
  if (!capa || capa.isDestroyed()) return;
  pasarPerfil();
  capa.webContents.send('juego', { editar: pedirEditor, motor: !!sesion.control?.motor, tamano: sesion.tamano, perfil: ajustes.perfiles[ajustes.perfil], indice: ajustes.perfil, color: ajustes.color, perfiles: ajustes.perfiles.map((p) => p.nombre), verTeclas: ajustes.verTeclas,
    marco: sesion.caja && !sesion.caja.completa ? MARCO : 0, lado: ladoPuesto, panelFuera, alto: sesion.caja && !sesion.caja.completa ? sesion.caja.height : 0, opacidad: ajustes.opacidad,
    atajos: { teclas: ajustes.atajoTeclas, editar: ajustes.atajoEditar, volver: ajustes.atajoVolver, terminar: ajustes.atajoTerminar } });
  motorAtento();
}
/** El atajo de «Volver al juego» funciona aunque el teclado esté en otra ventana. Solo existe durante la partida. */
let atajoPuesto = '';
function ponerAtajo(tecla) {
  if (atajoPuesto === tecla) return;
  if (atajoPuesto) globalShortcut.unregister(atajoPuesto);
  atajoPuesto = '';
  if (!tecla) return;
  if (globalShortcut.register(tecla, volverAlJuego)) atajoPuesto = tecla;
  else decir(`Otro programa ya usa la tecla ${tecla}. Para volver al juego haz clic en su ventana, o elige otra tecla en Atajos.`);
}
let enPausa = false, pedirEditor = false, enDialogo = false;
/** Abre un diálogo de archivos sobre la ventana que lo pide, sin que la capa del juego se esconda. */
async function dialogoDe(cual, opciones) {
  const duena = capa && !capa.isDestroyed() && capa.isFocused() ? capa : ventana;
  enDialogo = duena === capa;
  try { return await dialog[cual](duena, opciones); } finally { enDialogo = false; if (duena === capa && capa && !capa.isDestroyed()) capa.focus(); }
}
/** Mientras se apunta con el mouse capturado, Esc solo puede llegar al juego como atajo del sistema (ver web/juego.js). */
let escPuesta = false;
function escDelJuego(si) {
  if (si === escPuesta) return;
  if (!si) { globalShortcut.unregister('Escape'); escPuesta = false; return; }
  escPuesta = globalShortcut.register('Escape', () => { if (capa && !capa.isDestroyed() && capa.isFocused()) capa.webContents.send('juego', { tecla: 'Escape' }); });
}
/**
 * Al pasar a otro programa, la capa del juego (barra, teclas, avisos) desaparece entera: nada de Mobilador USB queda
 * encima de Chrome o de lo que se use. El video sigue siendo una ventana normal, que se tapa como cualquier otra.
 * Se vuelve al hacer clic en ella, con el atajo o con el botón del panel.
 */
function pausa(si) {
  if (!capa || capa.isDestroyed() || enPausa === si) return;
  enPausa = si;
  if (si) { escDelJuego(false); ratonDirecto(false); }
  if (si && sesion.control) sesion.control.soltarTodo();
  motorAtento();
  capa.webContents.send('juego', { pausa: si });
  capa.setAlwaysOnTop(!si, 'screen-saver');
  if (si) { if (sesion.caja?.completa) nativa.bajar(sesion.ventana); capa.hide(); esperarRegreso(); }
}
/**
 * La capa solo puede verse con el juego delante. Windows no siempre avisa de que se pasó a otro programa: no lo hace si la
 * capa nunca llegó a tener el teclado, ni si se minimiza solo el video. Por eso se comprueba, y no quedan teclas sueltas.
 */
let relojVigia = null, fueras = 0;
function vigilarCapa() {
  clearInterval(relojVigia); fueras = 0;
  relojVigia = setInterval(() => {
    if (!capa || capa.isDestroyed()) return clearInterval(relojVigia);
    if (enPausa || enDialogo) { fueras = 0; return; }
    const video = nativa.buscar(TITULO_JUEGO);
    if (nativa.minimizada(video)) return pausa(true);
    fueras = nativa.estaFuera(capa.getNativeWindowHandle(), video) ? fueras + 1 : 0;
    if (fueras > 1) pausa(true); // dos seguidas: al cambiar de ventana hay un instante de paso
  }, 150);
}
/** Mientras la capa está escondida se mira si el usuario volvió a la ventana del video. */
let relojRegreso = null;
function esperarRegreso() {
  clearTimeout(relojRegreso);
  relojRegreso = setTimeout(() => {
    if (!enPausa || !capa || capa.isDestroyed()) return;
    const video = nativa.buscar(TITULO_JUEGO);
    if (nativa.estaDelante(video) && !nativa.minimizada(video)) volverAlJuego(); else esperarRegreso();
  }, 150);
}
function volverAlJuego() {
  if (!capa || capa.isDestroyed()) return;
  nativa.subir(nativa.buscar(TITULO_JUEGO)); // primero el video, y la capa sobre él
  colocarVivo(); // minimizado no se pudo mover: ahora sí, por si el celular giró
  capa.show(); capa.moveTop(); capa.focus();
  if (!capa.isFocused()) nativa.activar(capa.getNativeWindowHandle());
  pausa(false);
  if (sesion.caja?.completa) nivelDeVideo();
}

function abrirCapa() {
  capa = new BrowserWindow({ ...lugarDeCapa(sesion.caja), frame: false, transparent: true, resizable: false, movable: true, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, backgroundColor: '#00000000', title: 'Mobilador USB',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false } });
  const esta = capa;
  esta.setAlwaysOnTop(true, 'screen-saver');
  enPausa = false;
  proteger(esta);
  esta.loadFile(web('juego.html'));
  esta.webContents.once('did-finish-load', () => { avisarCapa(); if (!esta.isFocused()) volverAlJuego(); });
  esta.on('blur', () => { if (!enDialogo) pausa(true); });
  esta.on('focus', () => pausa(false));
  vigilarCapa();
  // El motor mira qué ventana está delante: así deja de escuchar en el acto al pasar a otro programa.
  const asa = esta.getNativeWindowHandle(); alMotorDecir(`ventana ${process.platform === 'win32' ? (asa.length === 8 ? asa.readBigUInt64LE() : asa.readUInt32LE()) : 0}`);
  esta.on('focus', motorAtento); esta.on('blur', motorAtento);
  esta.on('closed', () => { escDelJuego(false); ratonDirecto(false); if (capa === esta) { capa = null; if (sesion.activa) terminar(); } });
  // Al soltar la ventana tras arrastrarla por su barra, el video se abre de nuevo en el sitio nuevo.
  let reloj = null;
  const movida = () => {
    if (colocando || capa !== esta || !sesion.activa || sesion.caja.completa) return;
    const b = esta.getBounds(), cx = Math.round(b.x + sesion.caja.width / 2), cy = Math.round(b.y + MARCO + sesion.caja.height / 2);
    if (cx === ajustes.juegoX && cy === ajustes.juegoY) return;
    const esperado = lugarDeCapa(sesion.caja);
    if (puestaAqui && b.x === puestaAqui.x && b.y === puestaAqui.y) return;
    if (!sesion.ventana && b.x === esperado.x && b.y === esperado.y) return;
    ajustes = sanear({ juegoX: cx, juegoY: cy }, ajustes); guardarAjustes();
    recolocar();
  };
  // Mientras se arrastra, la ventana de scrcpy va pegada a la barra, sin esperar a soltarla.
  const siguiendo = () => {
    if (colocando || capa !== esta || !sesion.activa || !sesion.ventana || sesion.caja.completa) return;
    const b = esta.getBounds();
    sesion.caja = { ...sesion.caja, x: b.x, y: b.y + MARCO };
    colocarVivo();
  };
  if (process.platform === 'win32') { esta.on('move', siguiendo); esta.on('moved', movida); }
  else esta.on('move', () => { clearTimeout(reloj); reloj = setTimeout(movida, 400); });
  ponerAtajo(ajustes.atajoVolver);
}

/**
 * Con una app de teclas, la velocidad del cursor la decide Android. Se ajusta mientras se juega y al terminar se deja como
 * estaba. El valor del celular se anota en disco antes de tocarlo: si la app se cierra de golpe, se devuelve en la siguiente.
 */
const notaPuntero = () => path.join(app.getPath('userData'), 'puntero.json');
const leerNota = () => { try { return JSON.parse(fs.readFileSync(notaPuntero(), 'utf8')); } catch { return {}; } };
let turnoPuntero = Promise.resolve();
function ajustarPuntero(serial, valor) { // valor 0: dejar el celular como estaba
  turnoPuntero = turnoPuntero.then(async () => {
    const nota = leerNota();
    if (!valor && !(serial in nota)) return;
    if (valor && !(serial in nota)) { nota[serial] = await adb.leerPuntero(serial); fs.writeFileSync(notaPuntero(), JSON.stringify(nota)); }
    await adb.ponerPuntero(serial, valor || nota[serial]);
    if (!valor) { delete nota[serial]; fs.writeFileSync(notaPuntero(), JSON.stringify(nota)); }
  }).catch(() => { if (valor) decir('El celular no dejó cambiar la velocidad del cursor. En Xiaomi, activa Depuración USB (ajustes de seguridad).'); });
  return turnoPuntero;
}

async function jugar(silencio = false) {
  if (sesion.activa || sesion.pedida) return;
  const d = elegido();
  if (!estado.listo) return decir('Falta scrcpy en la instalación. Vuelve a instalar la app.');
  if (!d) return decir('Conecta un celular y acepta el permiso de depuración USB.');
  sesion.pedida = true;
  if (!silencio) { sesion.enfriada = false; estado.aviso = ''; }
  try {
    sesion.celular = d; sesion.numero++;
    sesion.modo = ajustes.control; sesion.mando = ajustes.mando;
    if (sesion.modo === 'propio') {
      sesion.tamano = (await adb.tamano(d.serial, d)) || { ancho: Math.max(d.ancho, d.alto) || 2400, alto: Math.min(d.ancho, d.alto) || 1080 };
      editorAbierto = false; sesion.caja = cajaDelJuego(sesion.tamano);
      sesion.control = await abrirControl(adb, d.serial, path.join(carpeta, 'scrcpy-server'), paquete.scrcpy.version, (motivo) => {
        if (motivo === 'permiso') return decir(PERMISO_TOQUES);
        // Sin canal de toques no se puede jugar con mapeo propio: se termina y se explica.
        if (sesion.activa) terminar().then(() => decir('Se perdió la conexión que envía los toques al celular. Revisa el cable y vuelve a pulsar Jugar.'));
      }, { motor: rutaMotor(app), alMotor, receptor: app.isPackaged ? path.join(process.resourcesPath, 'receptor', 'receptor.jar') : path.join(__dirname, '..', 'vendor', 'receptor', 'receptor.jar') });
    }
    Object.assign(sesion, { activa: true, fps: null, ping: null, imagen: null, serial: d.serial, muestras: [], fpsMirado: false, saltados: 0, textura: false });
    medirDesdeCero();
    ajustarPuntero(d.serial, sesion.modo === 'app' ? ajustes.puntero : 0);
    abrirVideo();
    if (sesion.control) {
      abrirCapa();
      // Si una app de teclas sigue abierta en el celular, las dos mapearían a la vez: se avisa.
      buscarApps().then((apps) => {
        const abiertas = apps.filter((a) => a.abierta).map((a) => a.nombre);
        if (abiertas.length && sesion.activa && sesion.control) decir(`Dos mapeos a la vez: ${abiertas.join(' y ')} está abierta en el celular y también mapea. Ciérrala en Teclas y mouse, o cambia a App de teclas.`);
      }).catch(() => {});
    }
  } catch (e) {
    soltar();
    decir(`No se pudo iniciar: ${e.message}`);
  } finally { sesion.pedida = false; }
  avisar();
}

/** Vuelve a colocar la ventana del juego (tamaño, sitio o pantalla completa) y reabre el video ahí. */
let colocando = false, colocarOtraVez = false;
async function recolocar() {
  if (!sesion.activa || !sesion.control || !capa || capa.isDestroyed()) return;
  // Si llega otra petición mientras se coloca (un giro, otro clic), no se pierde: se atiende al terminar esta.
  if (colocando) { colocarOtraVez = true; return; }
  colocando = true;
  const partida = sesion.numero;
  try {
    const antes = sesion.caja;
    sesion.caja = cajaDelJuego(sesion.tamano);
    const c = sesion.caja, igual = c.x === antes.x && c.y === antes.y && c.width === antes.width && c.height === antes.height && c.completa === antes.completa;
    puestaAqui = lugarDeCapa(c);
    capa.setBounds(puestaAqui);
    // Si se puede, la ventana de scrcpy se mueve y cambia de tamaño al instante; si no, se reabre el video ahí.
    const vivo = !igual && colocarVivo();
    if (vivo && c.completa !== antes.completa) nivelDeVideo();
    if (!igual && !vivo) {
      await cerrarVideo();
      // Si mientras tanto la partida terminó o empezó otra, esta colocación ya no pinta nada.
      if (partida !== sesion.numero || !sesion.activa || !capa || capa.isDestroyed()) return;
      try { abrirVideo(); } catch (e) { soltar(); return decir(`No se pudo reabrir el video: ${e.message}`); }
    }
    avisarCapa(); avisar();
  } finally {
    setTimeout(() => {
      colocando = false;
      if (colocarOtraVez) { colocarOtraVez = false; recolocar(); }
    }, sesion.ventana ? 60 : 300);
  }
}

/** El celular giró. El marco del juego no se mueve: solo cambia de forma el video dentro de él. */
/** Cambiar la calidad en plena partida: se abre el video de nuevo con ella, sin tocar el control ni salir del juego. */
let relojCalidad = null;
const claveVideo = (a) => [a.tam, a.fps, a.codec, a.bitrate].join();
function alCambiarCalidad(antes) {
  if (!sesion.activa || !sesion.control || claveVideo(antes) === claveVideo(ajustes)) return;
  clearTimeout(relojCalidad);
  relojCalidad = setTimeout(async () => { // la barra de Mbps manda muchos valores seguidos: se usa el último
    const partida = sesion.numero;
    if (!sesion.activa || !sesion.control) return;
    sesion.enfriada = false; sesion.muestras = []; sesion.fpsMirado = false;
    await cerrarVideo();
    if (partida !== sesion.numero || !sesion.activa) return;
    try { abrirVideo(); } catch (e) { soltar(); decir(`No se pudo reabrir el video: ${e.message}`); }
  }, 700);
}

async function girar(tam) {
  if (tam.ancho === sesion.tamano.ancho && tam.alto === sesion.tamano.alto) return;
  if (sesion.control) sesion.control.soltarTodo(); // los dedos apoyados eran de la otra orientación
  sesion.tamano = tam; // desde ya, los toques van bien
  avisarCapa();
  if (colocarVivo() || nativa.disponible() || sesion.caja.completa) return;
  // Sin las funciones de Windows el video no se puede mover: se abre de nuevo en su sitio.
  const partida = sesion.numero;
  await cerrarVideo();
  if (partida !== sesion.numero || !sesion.activa) return;
  try { abrirVideo(); } catch (e) { soltar(); decir(`No se pudo reabrir el video: ${e.message}`); }
}

/** Deja todo como antes de la partida. */
function soltar() {
  pedirEditor = false;
  if (sesion.control) sesion.control.cerrar();
  lector.atender(path.dirname(rutaMotor(app)), 0);
  const p = sesion.proceso;
  if (sesion.serial) ajustarPuntero(sesion.serial, 0);
  Object.assign(sesion, { activa: false, perfilPasado: '', proceso: null, control: null, ventana: null, fps: null, serial: '', celular: null });
  if (p) matar(p);
  ponerAtajo('');
  if (capa && !capa.isDestroyed()) capa.destroy();
}

function terminar() {
  return new Promise((ok) => {
    const p = sesion.proceso;
    if (!p) { soltar(); avisar(); return ok(); }
    p.pedidoCierre = true;
    p.once('exit', () => ok());
    matar(p);
    // Si el cierre no llega a confirmarse, la partida se da por terminada igualmente.
    setTimeout(() => { if (sesion.proceso === p) { soltar(); avisar(); } ok(); }, 3000);
  });
}

/** Apps de teclas instaladas en el celular, y cuáles están abiertas ahora. */
async function buscarApps() {
  const d = elegido();
  const apps = d ? await adb.apps(d.serial) : [];
  // La app propia no cuenta como «abierta»: solo mapea cuando se le pide desde su botón flotante.
  for (const a of apps) a.abierta = !a.propia && await adb.corriendo(d.serial, a.paquete);
  estado.apps = apps;
  return apps;
}

// ---------- órdenes de la interfaz ----------
let pctAntes = 60; // tamaño al que vuelve el botón de maximizar
const TECLAS = { atras: 4, inicio: 3, recientes: 187, subir: 24, bajar: 25 };
const serialDe = (dato) => {
  const s = String(dato || '');
  if (!SERIAL.test(s) || !estado.dispositivos.some((d) => d.serial === s)) throw new Error('Ese celular ya no está conectado.');
  return s;
};

const ORDENES = {
  estado: () => foto(),
  cerrarAviso: () => { estado.aviso = ''; return foto(); },
  guardar: (dato) => {
    const antes = ajustes;
    ajustes = sanear(dato, ajustes);
    // Mientras se está conectando no se cambia la forma de control: la partida que arranca ya eligió la suya.
    if (sesion.pedida) ajustes = { ...ajustes, control: antes.control, mando: antes.mando };
    guardarAjustes();
    // Cambiar la forma de control con el juego abierto reinicia la partida: nunca quedan dos mapeos a la vez.
    if (sesion.activa && (antes.control !== ajustes.control || antes.mando !== ajustes.mando)) {
      terminar().then(() => jugar());
      return foto();
    }
    if (antes.puntero !== ajustes.puntero && sesion.activa && sesion.modo === 'app') ajustarPuntero(sesion.serial, ajustes.puntero);
    alCambiarCalidad(antes);
    if (capa && !capa.isDestroyed()) {
      ponerAtajo(ajustes.atajoVolver); avisarCapa(); avisarDatos();
      if (antes.juegoPct !== ajustes.juegoPct || antes.ventana !== ajustes.ventana) recolocar();
      if (antes.ventanaViva !== ajustes.ventanaViva && sesion.proceso) { sesion.ventana = null; buscarVentana(sesion.proceso); }
    }
    return foto();
  },
  // Botones de la barra de título del juego.
  ventanaJuego: (dato) => {
    // Se minimiza el video, que es el que está en la barra de tareas; la capa se esconde con él y vuelve con él.
    if (dato === 'minimizar') { pausa(true); return void nativa.minimizar(nativa.buscar(TITULO_JUEGO)); }
    const paso = { menos: -10, mas: 10 }[dato];
    if (paso) ajustes = sanear({ juegoPct: ajustes.juegoPct + paso }, ajustes);
    else if (dato === 'max') { ajustes = sanear({ juegoPct: ajustes.juegoPct === 100 ? (pctAntes || 60) : 100 }, ajustes); }
    else if (dato === 'completa') ajustes = sanear({ ventana: ajustes.ventana === 'completa' ? 'normal' : 'completa' }, ajustes);
    else if (dato === 'centrar') ajustes = sanear({ juegoX: CENTRADA, juegoY: CENTRADA }, ajustes);
    else return;
    if (ajustes.juegoPct !== 100) pctAntes = ajustes.juegoPct;
    guardarAjustes();
    recolocar();
  },
  // Edición en vivo: la capa del juego entrega el perfil actual ya retocado.
  guardarPerfil: (dato) => {
    const perfil = dato && dato.perfil, indice = dato && dato.indice;
    if (!perfil || typeof perfil !== 'object' || !Array.isArray(perfil.teclas)) throw new Error('Perfil no válido.');
    // Se guarda en el perfil que se abrió para editar, no en el que esté elegido ahora en el panel.
    if (!Number.isInteger(indice) || indice < 0 || indice >= ajustes.perfiles.length) throw new Error('Ese perfil ya no existe.');
    const perfiles = structuredClone(ajustes.perfiles);
    perfiles[indice] = perfil;
    ajustes = sanear({ perfiles }, ajustes); guardarAjustes();
    avisarCapa(); avisar();
    return true;
  },
  // Cambiar de esquema sin salir del editor. Con «nuevo» se crea uno vacío; con «quitar» se elimina el elegido. Devuelve el elegido para seguir editando.
  perfilVivo: (dato) => {
    if (dato === 'quitar') {
      if (ajustes.perfiles.length < 2) throw new Error('Es el único perfil.');
      ajustes = sanear({ perfiles: ajustes.perfiles.filter((_, i) => i !== ajustes.perfil), perfil: 0 }, ajustes);
    } else if (dato === 'nuevo') {
      const perfiles = structuredClone(ajustes.perfiles);
      perfiles.push({ nombre: `Perfil ${perfiles.length + 1}`, cursor: ajustes.teclaMaestra, teclas: [] });
      ajustes = sanear({ perfiles, perfil: perfiles.length - 1 }, ajustes);
    } else if (Number.isInteger(dato) && dato >= 0 && dato < ajustes.perfiles.length) ajustes = sanear({ perfil: dato }, ajustes);
    else if (dato !== 'actual') throw new Error('Ese perfil ya no existe.');
    guardarAjustes(); avisarCapa(); avisar();
    return { indice: ajustes.perfil, perfil: ajustes.perfiles[ajustes.perfil], perfiles: ajustes.perfiles.map((p) => p.nombre) };
  },
  exportar: async () => {
    const p = ajustes.perfiles[ajustes.perfil];
    const nombre = p.nombre.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'perfil';
    const { canceled, filePath } = await dialogoDe('showSaveDialog', { defaultPath: path.join(app.getPath('documents'), `${nombre}.json`), filters: [{ name: 'Perfil de Mobilador USB', extensions: ['json'] }] });
    if (canceled || !filePath) return;
    fs.writeFileSync(filePath, JSON.stringify({ mobilador: 1, perfil: p }, null, 2));
    return 'Perfil exportado';
  },
  importar: async () => {
    const { canceled, filePaths } = await dialogoDe('showOpenDialog', { properties: ['openFile'], filters: [{ name: 'Perfil de Mobilador USB', extensions: ['json'] }] });
    if (canceled || !filePaths[0]) return;
    let dato = null;
    try { if (fs.statSync(filePaths[0]).size < 2e6) dato = JSON.parse(fs.readFileSync(filePaths[0], 'utf8')); } catch { /* no es un perfil */ }
    if (!dato || !dato.perfil || !Array.isArray(dato.perfil.teclas)) throw new Error('Ese archivo no es un perfil de Mobilador USB.');
    // Lo que venga de fuera se revisa igual que lo guardado, y la tecla maestra sigue siendo la tuya.
    ajustes = sanear({ perfiles: [...ajustes.perfiles, { ...dato.perfil, cursor: ajustes.teclaMaestra }], perfil: ajustes.perfiles.length }, ajustes);
    guardarAjustes(); avisarCapa(); avisar();
    return 'Perfil importado';
  },
  modo: (dato) => { if (MODOS[dato]) { const antes = ajustes; ajustes = sanear(MODOS[dato], ajustes); guardarAjustes(); alCambiarCalidad(antes); } return foto(); },
  elegir: async (dato) => { const s = serialDe(dato); if (sesion.activa) await terminar(); ajustes.serial = s; guardarAjustes(); estado.apps = []; estado.bateria = null; return foto(); },
  jugar: async () => { await jugar(); return foto(); },
  terminar: async () => { await terminar(); return foto(); },
  volver: () => { volverAlJuego(); },
  // Las teclas se editan sobre el juego en marcha. Si aún no está abierto, se abre; el editor sale en cuanto se vea en horizontal.
  editarJuego: async () => {
    pedirEditor = true;
    if (!sesion.activa) await jugar();
    else if (capa && !capa.isDestroyed()) { volverAlJuego(); avisarCapa(); }
    else { pedirEditor = false; throw new Error('Termina la partida y vuelve a abrirla con Mapeo propio.'); }
    if (!sesion.activa) pedirEditor = false;
  },
  // La capa abre o cierra su editor: se le hace sitio al panel.
  editor: (dato) => { pedirEditor = false; if (editorAbierto === (dato === true)) return; editorAbierto = dato === true; motorAtento(); recolocar(); },
  // Solo cuando el mouse no da movimiento relativo (ver alMotor).
  movimiento: (dato) => { if (Array.isArray(dato) && dato.length === 2 && dato.every((n) => Number.isFinite(n) && Math.abs(n) < 10000)) alMotorDecir(`mouse ${dato.join(' ')}`); },
  // Vale como un gesto del usuario, porque lo es: acaba de pulsar la tecla maestra con el juego delante.
  gesto: () => { if (capa && !capa.isDestroyed() && capa.isFocused() && !enPausa) return capa.webContents.executeJavaScript("window.dispatchEvent(new Event('gesto')); true", true); },
  medidas: (dato) => { if (dato && typeof dato === 'object' && JSON.stringify(dato).length < 2000) medida.capa = dato; },
  diagnostico: () => { clipboard.writeText(informe()); return 'Diagnóstico copiado. Pégalo en el chat.'; },
  // Cambiar jugando la forma de girar: es la única manera de saber cuál lleva mejor ese juego.
  ratonDirecto: (dato) => { ratonDirecto(dato === true && !!capa && !capa.isDestroyed() && capa.isFocused() && !enPausa); },
  escGlobal: (dato) => { escDelJuego(dato === true && !!capa && !capa.isDestroyed() && capa.isFocused() && !enPausa); },
  tecla: async (dato) => { const d = elegido(); if (d && TECLAS[dato]) await adb.tecla(d.serial, TECLAS[dato]); },
  captura: async () => {
    const d = elegido(); if (!d) throw new Error('No hay celular conectado.');
    const archivo = path.join(carpetaDe('pictures'), `captura-${sello()}.png`);
    fs.writeFileSync(archivo, await adb.captura(d.serial));
    return 'Captura guardada en Imágenes, carpeta Mobilador USB.';
  },
  carpeta: (dato) => shell.openPath(carpetaDe(dato === 'videos' ? 'videos' : 'pictures')),
  apps: async () => { await buscarApps(); return foto(); },
  // Cierra en el celular una app de teclas (K2er, GG Mouse Pro) que estorbaría al mapeo propio.
  cerrarApp: async (dato) => {
    const d = elegido(), a = estado.apps.find((x) => x.id === dato);
    if (d && a) await adb.cerrarApp(d.serial, a.paquete);
    await buscarApps();
    if (estado.aviso.startsWith('Dos mapeos')) estado.aviso = '';
    return foto();
  },
  activarMovil: async () => {
    const d = elegido();
    if (!d) throw new Error('Conecta primero el celular.');
    const r = await adb.activarMovil(d.serial);
    if (!r.bien) throw new Error(r.dicho);
    return 'Servicio activado en el celular. Abre allí Mobilador USB e inicia el botón flotante.';
  },
  abrirApp: async (dato) => { const d = elegido(); const a = estado.apps.find((x) => x.id === dato); if (d && a) await adb.abrir(d.serial, a.paquete); },
  wifi: async (dato) => {
    const s = serialDe(dato);
    const ip = await adb.ip(s);
    if (!ip) throw new Error('El celular no está en una red Wi-Fi.');
    await adb.aWifi(s);
    await new Promise((r) => setTimeout(r, 2500));
    const r = await adb.conectar(`${ip}:5555`);
    if (!/connected/.test(r)) throw new Error('No se pudo conectar por Wi-Fi. La PC y el celular deben estar en la misma red.');
    return 'Conectado por Wi-Fi. Ya puedes quitar el cable.';
  },
  conectarIp: async (dato) => {
    const destino = ipValida(dato);
    if (!destino) throw new Error('Escribe una dirección como 192.168.1.20');
    const r = await adb.conectar(destino);
    if (!/connected/.test(r)) throw new Error('No se pudo conectar. Revisa la dirección y que el celular tenga la depuración activa.');
    return 'Celular conectado por Wi-Fi.';
  },
  desconectar: async (dato) => { await adb.desconectar(serialDe(dato)); },
  licencias: () => shell.openPath(app.isPackaged ? path.join(process.resourcesPath, 'AVISOS.md') : path.join(__dirname, '..', 'AVISOS.md')),
};

// ---------- ventanas y seguridad ----------
function proteger(v) {
  v.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  v.webContents.on('will-navigate', (e) => e.preventDefault());
  v.webContents.session.setPermissionRequestHandler((wc, permiso, responder) => responder(permiso === 'pointerLock' && capa && wc === capa.webContents));
}
// Solo se atiende al marco principal de nuestras dos ventanas, que además no pueden navegar a otra página.
const esDe = (evento, v) => !!v && !v.isDestroyed() && evento.sender === v.webContents && evento.senderFrame === v.webContents.mainFrame;

function abrirVentana() {
  ventana = new BrowserWindow({ width: 1180, height: 760, minWidth: 380, minHeight: 560, backgroundColor: '#0c0f14', title: 'Mobilador USB', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  proteger(ventana);
  ventana.loadFile(web('index.html'));
  ventana.once('ready-to-show', () => ventana.show());
  ventana.on('closed', () => { ventana = null; });
}

// Windows puede dar por tapada la capa transparente y dejar de atenderla a su ritmo: aquí no se quiere eso.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (ventana) { if (ventana.isMinimized()) ventana.restore(); ventana.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    cargarAjustes();
    ipcMain.handle('orden', async (evento, orden, dato) => {
      const desdeCapa = esDe(evento, capa);
      if (!esDe(evento, ventana) && !(desdeCapa && ['terminar', 'guardarPerfil', 'ventanaJuego', 'editor', 'perfilVivo', 'gesto', 'medidas', 'ratonDirecto', 'escGlobal', 'movimiento', 'tecla', 'importar', 'exportar'].includes(orden))) return { error: 'No permitido.' };
      if (!Object.hasOwn(ORDENES, orden)) return { error: 'Orden desconocida.' };
      try { return { dato: await ORDENES[orden](dato) }; } catch (e) { return { error: e.message || 'Algo falló.' }; }
    });
    ipcMain.on('toque', (evento, accion, id, x, y) => {
      if (!esDe(evento, capa) || !sesion.control || !sesion.tamano) return;
      if (![0, 1, 2].includes(accion) || !Number.isInteger(id) || id < 0 || id > 1000000 || !Number.isFinite(x) || !Number.isFinite(y)) return;
      medida.toques++; medida.atasco = Math.max(medida.atasco, sesion.control.atasco());
      sesion.control.tocar(accion, id, Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y)), sesion.tamano.ancho, sesion.tamano.alto);
    });
    abrirVentana();
    vigilar();
  });
  app.on('window-all-closed', () => app.quit());
  let saliendo = false;
  app.on('before-quit', (e) => {
    if (saliendo) return;
    saliendo = true; e.preventDefault();
    terminar().then(() => new Promise((ok) => setTimeout(ok, 450))).then(() => Promise.race([turnoPuntero, new Promise((ok) => setTimeout(ok, 2000))])).then(() => adb.apagar()).finally(() => app.quit());
  });
}
