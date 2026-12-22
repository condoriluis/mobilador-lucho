'use strict';
// luchodev: panel de control para jugar en la PC los juegos de un celular Android. Usa scrcpy y ADB por dentro.
const { app, BrowserWindow, ipcMain, shell, Menu, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { sanear, MODOS, modoActual } = require('./ajustes');
const { crearAdb, ipValida, SERIAL } = require('./adb');
const { argumentos, leerFps, explicar, encajar } = require('./scrcpy');
const { abrirControl } = require('./control');
const paquete = require('../package.json');

const carpeta = app.isPackaged ? path.join(process.resourcesPath, 'scrcpy') : path.join(__dirname, '..', 'vendor', 'scrcpy');
const binario = (n) => path.join(carpeta, process.platform === 'win32' ? `${n}.exe` : n);
const adb = crearAdb(binario('adb'));
const web = (archivo) => path.join(__dirname, '..', 'web', archivo);

let ventana = null;
let capa = null; // ventana transparente que recoge teclado y mouse sobre el juego
let ajustes = sanear({});
let archivoAjustes = '';
const fichas = new Map(); // datos de cada celular, por número de serie
const sesion = { activa: false, proceso: null, control: null, fps: null, serial: '', pedida: false, enfriada: false, tamano: null, caja: null };
const estado = { dispositivos: [], bateria: null, apps: [], aviso: '', listo: fs.existsSync(binario('scrcpy')) };

// ---------- ajustes ----------
function cargarAjustes() {
  archivoAjustes = path.join(app.getPath('userData'), 'ajustes.json');
  try { ajustes = sanear(JSON.parse(fs.readFileSync(archivoAjustes, 'utf8'))); } catch { ajustes = sanear({}); }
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
    sesion: { activa: sesion.activa, fps: sesion.fps, serial: sesion.serial } };
}
function avisar() { if (ventana && !ventana.isDestroyed()) ventana.webContents.send('estado', foto()); }
function decir(texto) { estado.aviso = texto; avisar(); }

// ---------- vigilancia de celulares ----------
let vuelta = 0;
async function vigilar() {
  try {
    const lista = await adb.dispositivos();
    for (const d of lista) {
      if (d.estado === 'listo' && !fichas.has(d.serial)) { const ficha = await adb.info(d.serial).catch(() => null); if (ficha) fichas.set(d.serial, ficha); }
      const f = fichas.get(d.serial);
      if (f) Object.assign(d, { nombre: `${f.marca} ${f.modelo}`.trim() || d.modelo, android: f.android, sdk: f.sdk, ancho: f.ancho, alto: f.alto });
      d.nombre = d.nombre || d.modelo || d.serial;
    }
    for (const s of fichas.keys()) if (!lista.some((d) => d.serial === s && d.estado === 'listo')) fichas.delete(s);
    estado.dispositivos = lista;
    const d = elegido();
    if (d && vuelta % 2 === 0) estado.bateria = await adb.bateria(d.serial).catch(() => null);
    if (!d) { estado.bateria = null; estado.apps = []; }
    if (sesion.activa) await cuidarSesion();
  } catch { estado.dispositivos = []; }
  vuelta++;
  avisar();
  setTimeout(vigilar, sesion.activa ? 2000 : 3000);
}

async function cuidarSesion() {
  const t = estado.bateria?.temp;
  if (ajustes.auto && !sesion.enfriada && typeof t === 'number' && t >= ajustes.aviso && modoActual(ajustes) !== 'frio') {
    sesion.enfriada = true;
    ajustes = sanear(MODOS.frio, ajustes); guardarAjustes();
    decir(`El celular llegó a ${t} °C. Se cambió a «Menos calor».`);
    await terminar(); await jugar(true);
    return;
  }
  if (sesion.control) {
    const tam = await adb.tamano(sesion.serial).catch(() => null);
    if (tam && (tam.ancho !== sesion.tamano?.ancho || tam.alto !== sesion.tamano?.alto)) { sesion.tamano = tam; avisarCapa(); }
  }
}

// ---------- partida ----------
function sello() {
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
function carpetaDe(tipo) {
  const c = path.join(app.getPath(tipo), 'luchodev');
  fs.mkdirSync(c, { recursive: true });
  return c;
}
const aPixeles = (r) => (process.platform === 'win32' ? screen.dipToScreenRect(null, r) : r);

/** Caja de la ventana del juego (en puntos de pantalla) cuando el mapeo es propio. */
function cajaDelJuego(tam) {
  const pantalla = screen.getDisplayMatching(ventana.getBounds());
  if (ajustes.ventana === 'completa') return pantalla.bounds;
  const zona = pantalla.workArea;
  const v = encajar({ width: Math.round(zona.width * 0.9), height: Math.round(zona.height * 0.9) }, tam.ancho, tam.alto);
  return { x: zona.x + Math.round((zona.width - v.width) / 2), y: zona.y + Math.round((zona.height - v.height) / 2), width: v.width, height: v.height };
}

function avisarCapa() {
  if (!capa || capa.isDestroyed()) return;
  capa.webContents.send('juego', { tamano: sesion.tamano, perfil: ajustes.perfiles[ajustes.perfil], verTeclas: ajustes.verTeclas });
}

function abrirCapa(caja) {
  capa = new BrowserWindow({ ...caja, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, backgroundColor: '#00000000', title: 'luchodev',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  capa.setAlwaysOnTop(true, 'screen-saver');
  proteger(capa);
  capa.loadFile(web('juego.html'));
  capa.webContents.once('did-finish-load', () => { avisarCapa(); capa.focus(); });
  capa.on('closed', () => { capa = null; if (sesion.activa) terminar(); });
}

async function jugar(silencio = false) {
  if (sesion.activa || sesion.pedida) return;
  const d = elegido();
  if (!estado.listo) return decir('Falta scrcpy en la instalación. Vuelve a instalar la app.');
  if (!d) return decir('Conecta un celular y acepta el permiso de depuración USB.');
  sesion.pedida = true;
  if (!silencio) { sesion.enfriada = false; estado.aviso = ''; }
  try {
    const propio = ajustes.control === 'propio';
    let rect = null;
    if (propio) {
      sesion.tamano = (await adb.tamano(d.serial)) || { ancho: Math.max(d.ancho, d.alto) || 2400, alto: Math.min(d.ancho, d.alto) || 1080 };
      sesion.caja = cajaDelJuego(sesion.tamano);
      rect = aPixeles(sesion.caja);
      sesion.control = await abrirControl(adb, d.serial, path.join(carpeta, 'scrcpy-server'), paquete.scrcpy.version);
    }
    const grabarEn = ajustes.grabar ? path.join(carpetaDe('videos'), `partida-${sello()}.mkv`) : '';
    const proceso = spawn(binario('scrcpy'), argumentos(ajustes, { serial: d.serial, sdk: d.sdk, grabarEn, rect }),
      { cwd: carpeta, env: { ...process.env, ADB: adb.ruta }, windowsHide: true });
    let salida = '';
    const leer = (trozo) => {
      salida = (salida + trozo).slice(-6000);
      for (const linea of String(trozo).split(/\r?\n/)) { const f = leerFps(linea); if (f !== null) sesion.fps = f; }
    };
    proceso.stdout.on('data', leer); proceso.stderr.on('data', leer);
    proceso.on('error', () => { soltar(proceso); decir('No se pudo abrir scrcpy.'); });
    proceso.on('exit', (codigo) => {
      const propia = proceso.pedidoCierre;
      soltar(proceso);
      if (!propia && codigo) decir(explicar(salida)); else avisar();
    });
    Object.assign(sesion, { activa: true, proceso, fps: null, serial: d.serial });
    if (propio) {
      abrirCapa(sesion.caja);
      // La ventana de scrcpy aparece después y se queda con el teclado: se lo devolvemos a la capa.
      for (const ms of [1500, 3000, 5000]) setTimeout(() => { if (capa && !capa.isDestroyed() && sesion.proceso === proceso) capa.focus(); }, ms);
    }
  } catch (e) {
    soltar(null);
    decir(`No se pudo iniciar: ${e.message}`);
  } finally { sesion.pedida = false; }
  avisar();
}

function soltar(proceso) {
  if (proceso && sesion.proceso && proceso !== sesion.proceso) return;
  if (sesion.control) sesion.control.cerrar();
  Object.assign(sesion, { activa: false, proceso: null, control: null, fps: null, serial: '' });
  if (capa && !capa.isDestroyed()) capa.destroy();
}

function terminar() {
  return new Promise((ok) => {
    const p = sesion.proceso;
    if (!p) { soltar(null); avisar(); return ok(); }
    p.pedidoCierre = true;
    p.once('exit', () => ok());
    p.kill();
    setTimeout(ok, 3000);
  });
}

// ---------- órdenes de la interfaz ----------
const TECLAS = { atras: 4, inicio: 3, recientes: 187, subir: 24, bajar: 25 };
const serialDe = (dato) => {
  const s = String(dato || '');
  if (!SERIAL.test(s) || !estado.dispositivos.some((d) => d.serial === s)) throw new Error('Ese celular ya no está conectado.');
  return s;
};

const ORDENES = {
  estado: () => foto(),
  guardar: (dato) => { ajustes = sanear(dato, ajustes); guardarAjustes(); avisarCapa(); return foto(); },
  modo: (dato) => { if (MODOS[dato]) { ajustes = sanear(MODOS[dato], ajustes); guardarAjustes(); } return foto(); },
  elegir: async (dato) => { const s = serialDe(dato); if (sesion.activa) await terminar(); ajustes.serial = s; guardarAjustes(); estado.apps = []; estado.bateria = null; return foto(); },
  jugar: async () => { await jugar(); return foto(); },
  terminar: async () => { await terminar(); return foto(); },
  tecla: async (dato) => { const d = elegido(); if (d && TECLAS[dato]) await adb.tecla(d.serial, TECLAS[dato]); },
  captura: async () => {
    const d = elegido(); if (!d) throw new Error('No hay celular conectado.');
    const archivo = path.join(carpetaDe('pictures'), `captura-${sello()}.png`);
    fs.writeFileSync(archivo, await adb.captura(d.serial));
    return 'Captura guardada en Imágenes, carpeta luchodev.';
  },
  fondo: async () => {
    const d = elegido(); if (!d) throw new Error('No hay celular conectado.');
    return `data:image/png;base64,${(await adb.captura(d.serial)).toString('base64')}`;
  },
  carpeta: (dato) => shell.openPath(carpetaDe(dato === 'videos' ? 'videos' : 'pictures')),
  apps: async () => { const d = elegido(); estado.apps = d ? await adb.apps(d.serial) : []; return foto(); },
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
  ventana = new BrowserWindow({ width: 1180, height: 760, minWidth: 380, minHeight: 560, backgroundColor: '#111315', title: 'luchodev', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  proteger(ventana);
  ventana.loadFile(web('index.html'));
  ventana.once('ready-to-show', () => ventana.show());
  ventana.on('closed', () => { ventana = null; });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (ventana) { if (ventana.isMinimized()) ventana.restore(); ventana.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    cargarAjustes();
    ipcMain.handle('orden', async (evento, orden, dato) => {
      const desdeCapa = esDe(evento, capa);
      if (!esDe(evento, ventana) && !(desdeCapa && orden === 'terminar')) return { error: 'No permitido.' };
      if (!Object.hasOwn(ORDENES, orden)) return { error: 'Orden desconocida.' };
      try { return { dato: await ORDENES[orden](dato) }; } catch (e) { return { error: e.message || 'Algo falló.' }; }
    });
    ipcMain.on('toque', (evento, accion, id, x, y) => {
      if (!esDe(evento, capa) || !sesion.control || !sesion.tamano) return;
      if (![0, 1, 2].includes(accion) || !Number.isInteger(id) || id < 0 || id > 5000 || !Number.isFinite(x) || !Number.isFinite(y)) return;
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
    terminar().then(() => adb.apagar()).finally(() => app.quit());
  });
}
