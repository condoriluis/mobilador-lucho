'use strict';
// Todo lo que se le pide al celular por ADB. Los comandos son fijos: nada de lo que escribe la persona llega a una shell.
const net = require('node:net');
const { execFile } = require('node:child_process');

const SERIAL = /^[A-Za-z0-9._:\-\[\]]{1,80}$/;
const esWifi = (serial) => /:\d+$/.test(serial) || serial.includes('._adb');

function leerDispositivos(salida) {
  return salida.split(/\r?\n/).slice(1).map((l) => /^(\S+)\s+(device|unauthorized|offline|authorizing|no permissions)\b(.*)$/.exec(l.trim()))
    .filter((m) => m && SERIAL.test(m[1]))
    .map((m) => ({ serial: m[1], estado: m[2] === 'device' ? 'listo' : m[2] === 'unauthorized' || m[2] === 'authorizing' ? 'permiso' : 'apagado',
      modelo: (/model:(\S+)/.exec(m[3]) || [])[1]?.replace(/_/g, ' ') || '', wifi: esWifi(m[1]) }));
}

function leerBateria(salida) {
  const n = (k) => { const m = new RegExp(`^\\s*${k}:\\s*(-?\\d+)`, 'm').exec(salida); return m ? Number(m[1]) : null; };
  const t = n('temperature');
  return { nivel: n('level'), temp: t === null ? null : Math.round(t) / 10 };
}

function leerInfo(salida) {
  const l = salida.split(/\r?\n/).map((x) => x.trim());
  // `wm size` da el tamaño físico y, si la resolución está cambiada, el que se usa de verdad («Override size»).
  const resto = l.slice(4).join(' ');
  const m = /Override size:\s*(\d+)x(\d+)/.exec(resto) || /(\d+)x(\d+)/.exec(resto) || [];
  return { marca: l[0] || '', modelo: l[1] || '', android: l[2] || '', sdk: Number(l[3]) || 0, ancho: Number(m[1]) || 0, alto: Number(m[2]) || 0 };
}

/**
 * Tamaño de la pantalla del celular tal como está girada ahora, que es el espacio donde caen los toques.
 * Mientras scrcpy transmite, el celular tiene además una pantalla interna más pequeña (la copia que se envía a la PC):
 * por eso se busca la pantalla 0 y, de lo leído, solo se toma hacia dónde está girada. Las medidas son las reales
 * del celular (`real`), no las de la copia.
 */
function leerTamano(salida, real) {
  let pantalla = null, principal = null, primera = null;
  for (const linea of salida.split(/\r?\n/)) {
    const id = /mDisplayId=(\d+)/.exec(linea);
    if (id) pantalla = Number(id[1]);
    const m = /cur=(\d+)x(\d+)/.exec(linea);
    if (!m) continue;
    const t = { ancho: Number(m[1]), alto: Number(m[2]) };
    primera ??= t;
    if (pantalla === 0) principal ??= t;
  }
  const t = principal || primera;
  if (!t) return null;
  if (!real || !real.ancho || !real.alto) return t;
  const largo = Math.max(real.ancho, real.alto), corto = Math.min(real.ancho, real.alto);
  return t.ancho >= t.alto ? { ancho: largo, alto: corto } : { ancho: corto, alto: largo };
}

function leerIp(salida) {
  const m = /inet (\d{1,3}(?:\.\d{1,3}){3})\//.exec(salida);
  return m ? m[1] : '';
}

/** Dirección IPv4 con puerto opcional, o cadena vacía si no vale. */
function ipValida(v) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?$/.exec(String(v).trim());
  if (!m || m.slice(1, 5).some((o) => Number(o) > 255) || (m[5] && (Number(m[5]) < 1 || Number(m[5]) > 65535))) return '';
  return `${m.slice(1, 5).map(Number).join('.')}:${m[5] || 5555}`;
}

const APPS = [
  { id: 'k2er', nombre: 'K2er', patron: /k2er/i },
  { id: 'gg', nombre: 'GG Mouse Pro', patron: /zjx\.ztez|ggmouse|gg\.mouse/i },
  // La app de teclas de esta misma casa: se activa desde aquí (ver android/).
  { id: 'mobilador', nombre: 'Mobilador USB para Android', patron: /^dev\.luchodev\.mobilador$/, propia: true },
];
const GUION_MOVIL = '/storage/emulated/0/Android/data/dev.luchodev.mobilador/files/activar.sh';

/** Lo que contestó el guion de activación del celular, en una frase. */
function leerActivacion(fallo, salida, error) {
  const todo = `${salida || ''}\n${error || ''}`;
  if (/No such file|can't open|cannot open|not found/i.test(todo)) return { bien: false, dicho: 'Abre una vez la app Mobilador USB en el celular y vuelve a pulsar Activar.' };
  const lineas = todo.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const dicho = (lineas.pop() || (fallo ? 'El celular no contestó.' : 'Activado.')).slice(0, 300);
  return { bien: !fallo && /activado/i.test(dicho), dicho };
}

function leerApps(salida) {
  const paquetes = salida.split(/\r?\n/).map((l) => l.replace(/^package:/, '').trim()).filter((p) => /^[A-Za-z0-9._]+$/.test(p));
  return APPS.map((a) => ({ id: a.id, nombre: a.nombre, propia: !!a.propia, paquete: paquetes.find((p) => a.patron.test(p)) || '' })).filter((a) => a.paquete);
}

function leerFreno(salida) {
  return { ahorro: /^\s*1\s*$/m.test(salida.split(/\r?\n/)[0]), calor: Number(/Thermal Status:\s*(\d+)/.exec(salida)?.[1] || 0) };
}

/**
 * Habla directamente con el servidor de adb que ya está en marcha. Lanzar adb.exe frena un instante todo el programa, y
 * con él los toques: durante la partida se usa esto, y adb.exe solo si no contesta.
 */
function directo(servicios, espera = 4000) {
  return new Promise((ok, mal) => {
    const s = net.connect(Number(process.env.ANDROID_ADB_SERVER_PORT) || 5037, '127.0.0.1');
    let datos = Buffer.alloc(0), n = 0;
    const fin = (e) => { clearTimeout(reloj); s.destroy(); if (e) mal(e); else ok(datos.toString('utf8')); };
    const reloj = setTimeout(() => fin(new Error('adb no contesta')), espera);
    const pedir = () => s.write(Buffer.byteLength(servicios[n]).toString(16).padStart(4, '0') + servicios[n]);
    s.setNoDelay(true);
    s.on('connect', pedir); s.on('error', fin);
    s.on('data', (d) => {
      datos = Buffer.concat([datos, d]);
      while (n < servicios.length && datos.length >= 4) {
        if (datos.toString('latin1', 0, 4) !== 'OKAY') return fin(new Error('adb lo rechazó'));
        datos = datos.subarray(4); n++;
        if (n < servicios.length) pedir();
      }
    });
    s.on('end', () => fin(n < servicios.length ? new Error('adb cortó') : null));
  });
}
const enCelular = (serial, orden) => { if (!SERIAL.test(serial)) throw new Error('Celular no válido'); return directo([`host:transport:${serial}`, `shell:${orden}`]); };
/** Milisegundos de una respuesta de `ping`, o null. */
const leerPing = (salida) => { const m = /time[=<]([\d.]+) ?ms/.exec(salida); return m ? Math.max(1, Math.round(Number(m[1]))) : null; };

function crearAdb(ruta) {
  const correr = (args, { binario = false, espera = 8000 } = {}) => new Promise((ok, mal) => {
    execFile(ruta, args, { timeout: espera, windowsHide: true, maxBuffer: 64 * 1024 * 1024, encoding: binario ? 'buffer' : 'utf8' },
      (e, salida, error) => (e ? mal(new Error(String(error || e.message).trim().slice(0, 300))) : ok(salida)));
  });
  const en = (serial, ...args) => { if (!SERIAL.test(serial)) throw new Error('Celular no válido'); return ['-s', serial, ...args]; };
  return {
    ruta, correr, en,
    dispositivos: async () => leerDispositivos(await directo(['host:devices-l']).then((t) => `lista\n${t.slice(4)}`).catch(() => correr(['devices', '-l'], { espera: 15000 }))),
    info: async (s) => leerInfo(await correr(en(s, 'shell', 'getprop ro.product.manufacturer; getprop ro.product.model; getprop ro.build.version.release; getprop ro.build.version.sdk; wm size'))),
    bateria: async (s) => leerBateria(await enCelular(s, 'dumpsys battery').catch(() => correr(en(s, 'shell', 'dumpsys', 'battery')))),
    tamano: async (s, real) => leerTamano(await correr(en(s, 'shell', 'dumpsys window displays | grep -m6 -E "mDisplayId=|cur="')), real),
    apps: async (s) => leerApps(await correr(en(s, 'shell', 'pm', 'list', 'packages'))),
    /** true si esa app tiene algún proceso en marcha en el celular. */
    corriendo: async (s, paquete) => { if (!/^[A-Za-z0-9._]+$/.test(paquete)) return false; return (await correr(en(s, 'shell', 'pidof', paquete)).catch(() => '')).trim() !== ''; },
    cerrarApp: (s, paquete) => { if (!/^[A-Za-z0-9._]+$/.test(paquete)) throw new Error('App no válida'); return correr(en(s, 'shell', 'am', 'force-stop', paquete)); },
    abrir: (s, paquete) => { if (!/^[A-Za-z0-9._]+$/.test(paquete)) throw new Error('App no válida'); return correr(en(s, 'shell', 'monkey', '-p', paquete, '-c', 'android.intent.category.LAUNCHER', '1')); },
    /** Lo que tarda en ir y volver un aviso del celular a internet: lo mismo que nota el juego. */
    ping: async (s) => leerPing(await enCelular(s, 'ping -c 1 -W 1 8.8.8.8').catch(() => '')),
    /** ¿Está el celular frenando los juegos? Ahorro de batería y estado térmico de Android (0 normal, 2 o más ya frena). */
    freno: async (s) => leerFreno(await correr(en(s, 'shell', 'settings get global low_power; dumpsys thermalservice | grep -m1 "Thermal Status"'))),
    /** Arranca en el celular el servicio de teclas de Mobilador USB para Android. Devuelve { bien, dicho }. */
    activarMovil: (s) => new Promise((ok) => execFile(ruta, en(s, 'shell', 'sh', GUION_MOVIL), { timeout: 30000, windowsHide: true }, (e, salida, error) => ok(leerActivacion(e, salida, error)))),
    /** Velocidad del cursor de Android, de -7 a 7. Vacío: el celular nunca la cambió. */
    leerPuntero: async (s) => { const v = (await correr(en(s, 'shell', 'settings', 'get', 'system', 'pointer_speed'))).trim(); return /^-?[0-7]$/.test(v) ? v : ''; },
    ponerPuntero: (s, v) => correr(en(s, 'shell', 'settings', ...(v === '' ? ['delete', 'system', 'pointer_speed'] : ['put', 'system', 'pointer_speed', String(Number(v))]))),
    tecla: (s, codigo) => correr(en(s, 'shell', 'input', 'keyevent', String(Number(codigo)))),
    captura: (s) => correr(en(s, 'exec-out', 'screencap', '-p'), { binario: true, espera: 15000 }),
    ip: async (s) => leerIp(await correr(en(s, 'shell', 'ip', '-f', 'inet', 'addr', 'show', 'wlan0'))),
    aWifi: (s) => correr(en(s, 'tcpip', '5555'), { espera: 15000 }),
    conectar: (destino) => correr(['connect', destino], { espera: 15000 }),
    desconectar: (destino) => correr(['disconnect', destino]),
    apagar: () => correr(['kill-server']).catch(() => {}),
  };
}

module.exports = { crearAdb, leerDispositivos, leerBateria, leerInfo, leerTamano, leerIp, leerApps, leerActivacion, leerFreno, leerPing, directo, ipValida, SERIAL };
