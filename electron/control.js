'use strict';
// Canal de toques propio: un segundo servidor de scrcpy, sin video ni audio, que solo recibe toques.
const net = require('node:net');
const { spawn } = require('node:child_process');
const { toque } = require('./scrcpy');


function puertoLibre() {
  return new Promise((ok, mal) => {
    const s = net.createServer();
    s.once('error', mal);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
  });
}

/** Conecta y espera el byte de saludo: con `adb forward` el puerto acepta aunque el celular aún no escuche. */
function intentar(puerto) {
  return new Promise((ok, mal) => {
    const s = net.connect({ host: '127.0.0.1', port: puerto });
    const fallo = () => { s.destroy(); mal(new Error('sin respuesta')); };
    const reloj = setTimeout(fallo, 1500);
    s.once('error', fallo); s.once('close', fallo);
    s.once('data', () => { clearTimeout(reloj); s.removeListener('close', fallo); s.removeListener('error', fallo); ok(s); });
  });
}

async function abrirControl(adb, serial, servidor, version) {
  const scid = (1 + Math.floor(Math.random() * 0x7ffffffe)).toString(16).padStart(8, '0');
  // Un archivo por partida: así el borrado de una no pisa el arranque de la siguiente.
  const DESTINO = `/data/local/tmp/luchodev-${scid}.jar`;
  await adb.correr(adb.en(serial, 'push', servidor, DESTINO), { espera: 20000 });
  const puerto = await puertoLibre();
  await adb.correr(adb.en(serial, 'forward', `tcp:${puerto}`, `localabstract:scrcpy_${scid}`));
  const proceso = spawn(adb.ruta, adb.en(serial, 'shell', `CLASSPATH=${DESTINO}`, 'app_process', '/', 'com.genymobile.scrcpy.Server', version,
    `scid=${scid}`, 'log_level=warn', 'video=false', 'audio=false', 'control=true', 'tunnel_forward=true', 'cleanup=false',
    'send_device_meta=false', 'send_dummy_byte=true', 'power_on=false', 'clipboard_autosync=false'), { windowsHide: true, stdio: 'ignore' });
  let enchufe = null;
  const cerrar = () => {
    if (enchufe) enchufe.destroy();
    enchufe = null;
    proceso.kill();
    adb.correr(adb.en(serial, 'forward', '--remove', `tcp:${puerto}`)).catch(() => {});
    adb.correr(adb.en(serial, 'shell', 'rm', '-f', DESTINO)).catch(() => {}); // no se deja nada en el celular
  };
  try {
    for (let i = 0; i < 30 && !enchufe; i++) {
      enchufe = await intentar(puerto).catch(() => null);
      if (!enchufe) await new Promise((r) => setTimeout(r, 200));
    }
    if (!enchufe) throw new Error('El celular no aceptó el canal de toques.');
  } catch (e) { cerrar(); throw e; }
  enchufe.setNoDelay(true);
  enchufe.on('data', () => {});
  enchufe.on('error', () => {});
  return {
    cerrar,
    /** x e y van de 0 a 1 sobre la pantalla del celular en su giro actual. */
    tocar(accion, id, x, y, ancho, alto) {
      if (enchufe && !enchufe.destroyed) enchufe.write(toque(accion, id, x * ancho, y * alto, ancho, alto));
    },
  };
}

module.exports = { abrirControl };
