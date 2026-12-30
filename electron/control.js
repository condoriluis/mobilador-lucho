'use strict';
// Canal de toques. En el celular los recibe nuestro receptor (carpeta receptor/). Si un Android no lo admite, lo hace un segundo
// servidor de scrcpy, sin video ni audio.
const net = require('node:net');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { toque } = require('./scrcpy');
const { abrirMotor } = require('./motor');


function puertoLibre() {
  return new Promise((ok, mal) => {
    const s = net.createServer();
    s.once('error', mal);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
  });
}

/**
 * Guardián de los dedos. El celular solo entiende secuencias con sentido: apoyar, mover, levantar. Un «levantar» de un
 * dedo que no estaba apoyado se toma como un dedo nuevo y deja el control táctil corrupto (el joystick se vuelve loco).
 * Por eso todo pasa por aquí y lo que no tiene sentido se descarta o se corrige, venga de donde venga.
 */
const MAX_DEDOS = 10; // los que admite el servidor de scrcpy a la vez
function crearDedos() {
  const apoyados = new Map();
  return {
    apoyados,
    /** Devuelve la acción que de verdad hay que enviar (0 apoyar, 1 levantar, 2 mover) o null si no hay que enviar nada. */
    paso(accion, id, datos) {
      const esta = apoyados.has(id);
      if (accion === 1) { if (!esta) return null; apoyados.delete(id); return 1; }
      if (accion === 2) { if (!esta) return null; apoyados.set(id, datos); return 2; }
      if (esta) { apoyados.set(id, datos); return 2; } // ya estaba apoyado: es un movimiento
      if (apoyados.size >= MAX_DEDOS) return null;
      apoyados.set(id, datos);
      return 0;
    },
  };
}

/** Conecta y espera el byte de saludo: con `adb forward` el puerto acepta aunque el celular aún no escuche. */
function intentar(puerto) {
  return new Promise((ok, mal) => {
    const s = net.connect({ host: '127.0.0.1', port: puerto });
    const fallo = () => { s.destroy(); mal(new Error('sin respuesta')); };
    const reloj = setTimeout(fallo, 1500);
    s.once('error', fallo); s.once('close', fallo);
    s.once('data', (d) => { s.fino = d[0] === 3; clearTimeout(reloj); s.removeListener('close', fallo); s.removeListener('error', fallo); ok(s); });
  });
}

/**
 * Abre el canal. `alFallar(motivo)` avisa si el celular rechaza los toques ('permiso') o si el canal se cae ('cerrado').
 */
async function abrirControl(adb, serial, servidor, version, alFallar = () => {}, { receptor = '', ...opciones } = {}) {
  if (receptor && fs.existsSync(receptor)) {
    try { return await abrirCanal(adb, serial, receptor, (scid) => ['lcz.Toques', `scrcpy_${scid}`], alFallar, { ...opciones, propio: true }); } catch { /* este Android no lo admite: sigue scrcpy */ }
  }
  return abrirCanal(adb, serial, servidor, (scid) => ['com.genymobile.scrcpy.Server', version,
    `scid=${scid}`, 'log_level=warn', 'video=false', 'audio=false', 'control=true', 'tunnel_forward=true', 'cleanup=false',
    'send_device_meta=false', 'send_dummy_byte=true', 'power_on=false', 'clipboard_autosync=false'], alFallar, opciones);
}
async function abrirCanal(adb, serial, servidor, programa, alFallar, { motor: rutaDelMotor = '', alMotor = () => {}, propio = false } = {}) {
  const scid = (1 + Math.floor(Math.random() * 0x7ffffffe)).toString(16).padStart(8, '0');
  // Un archivo por partida: así el borrado de una no pisa el arranque de la siguiente.
  const DESTINO = `/data/local/tmp/mobilador-${scid}.jar`;
  await adb.correr(adb.en(serial, 'push', servidor, DESTINO), { espera: 20000 });
  const puerto = await puertoLibre();
  await adb.correr(adb.en(serial, 'forward', `tcp:${puerto}`, `localabstract:scrcpy_${scid}`));
  const proceso = spawn(adb.ruta, adb.en(serial, 'shell', `CLASSPATH=${DESTINO}`, 'app_process', '/', ...programa(scid)), { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let enchufe = null, motor = null, cerrado = false, avisado = false, muerto = false, dicho = '';
  // Dedos que siguen apoyados, con su último sitio: hay que levantarlos antes de irse o se quedan pegados en el celular.
  const dedos = crearDedos(), apoyados = dedos.apoyados;
  // El servidor escribe aquí sus errores. El más común: el celular no deja simular toques.
  const leer = (trozo) => {
    dicho = (dicho + trozo).slice(-300);
    if (!avisado && /INJECT_EVENTS|Injecting input events/i.test(String(trozo))) { avisado = true; alFallar('permiso'); }
  };
  proceso.stdout.on('data', leer); proceso.stderr.on('data', leer);
  proceso.on('exit', () => { muerto = true; if (!cerrado) alFallar('cerrado'); });
  proceso.on('error', () => { muerto = true; });
  /** Levanta todos los dedos que sigan apoyados. */
  const soltarTodo = () => {
    if (motor) return motor.decir('soltar');
    if (!enchufe || enchufe.destroyed) return;
    for (const [id, d] of apoyados) enchufe.write(toque(1, id, d.x, d.y, d.ancho, d.alto, enchufe.fino));
    apoyados.clear();
  };
  const cerrar = () => {
    cerrado = true;
    soltarTodo();
    if (motor) motor.cerrar(); // levanta los dedos y se va
    // Se deja salir lo pendiente (los dedos levantados) antes de cortar.
    const viejo = enchufe;
    enchufe = null;
    if (viejo) { viejo.end(); setTimeout(() => viejo.destroy(), 300); }
    setTimeout(() => proceso.kill(), 300);
    adb.correr(adb.en(serial, 'forward', '--remove', `tcp:${puerto}`)).catch(() => {});
    adb.correr(adb.en(serial, 'shell', 'rm', '-f', DESTINO)).catch(() => {}); // no se deja nada en el celular
  };
  try {
    // Si el servidor de toques ya murió no tiene sentido seguir llamando.
    // El servidor atiende una sola conexión: con el motor nativo es la suya, y si no arranca se usa la de aquí.
    const hasta = Date.now() + 8000;
    while (rutaDelMotor && !motor && !muerto && Date.now() < hasta) {
      motor = await abrirMotor(rutaDelMotor, puerto, (que, dato) => { if (que === 'cerrado') { muerto = true; if (!cerrado) alFallar('cerrado'); } else alMotor(que, dato); });
      if (!motor) await new Promise((r) => setTimeout(r, 200));
    }
    for (let i = 0; i < 30 && !enchufe && !motor && !muerto; i++) {
      enchufe = await intentar(puerto).catch(() => null);
      if (!enchufe) await new Promise((r) => setTimeout(r, 200));
    }
    if (!enchufe && !motor) throw new Error(`El celular no aceptó el canal de toques.${dicho.trim() ? ` Dijo: ${dicho.trim().split(/\r?\n/).pop().slice(0, 160)}` : ''}`);
  } catch (e) { cerrar(); throw e; }
  if (enchufe) { enchufe.setNoDelay(true); enchufe.on('data', () => {}); enchufe.on('error', () => {}); }
  return {
    /** Lo que aún no salió hacia el celular: si crece, los toques llegan tarde. */
    atasco: () => (enchufe && !enchufe.destroyed ? enchufe.writableLength : 0),
    cerrar, soltarTodo, propio,
    /** Órdenes para el motor nativo, si está en marcha. */
    motor: motor && motor.decir,
    /** La ventana del motor a la que el lector pasa lo que se pulsa (ver lector.js). */
    buzon: motor ? motor.buzon : 0,
    /** x e y van de 0 a 1 sobre la pantalla del celular en su giro actual. */
    tocar(accion, id, x, y, ancho, alto) {
      if (motor) return motor.decir(`t ${accion} ${id} ${x} ${y}`);
      if (!enchufe || enchufe.destroyed) return;
      const real = dedos.paso(accion, id, { x: x * ancho, y: y * alto, ancho, alto });
      if (real !== null) enchufe.write(toque(real, id, x * ancho, y * alto, ancho, alto, enchufe.fino));
    },
  };
}

module.exports = { abrirControl, crearDedos };
