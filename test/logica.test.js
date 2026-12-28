'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sanear, MODOS, modoActual } = require('../electron/ajustes');
const { argumentos, leerFps, explicar, encajar, toque, lineaCmd } = require('../electron/scrcpy');
const adb = require('../electron/adb');
const { crearDedos } = require('../electron/control');

test('los ajustes inválidos vuelven a su valor por defecto', () => {
  const a = sanear({ fps: '999', bitrate: 500, audio: 'sí', control: 'rm -rf', perfiles: 'x', serial: 'a\u0000b' });
  assert.equal(a.fps, '0'); assert.equal(a.bitrate, 60); assert.equal(a.audio, true); assert.equal(a.control, 'app');
  assert.equal(a.serial, 'ab'); assert.equal(a.perfiles.length, 1);
});
test('un cambio parcial conserva el resto', () => {
  const a = sanear({ fps: '90' }, sanear({ tam: '1024' }));
  assert.equal(a.tam, '1024'); assert.equal(a.fps, '90');
});
test('las teclas de un perfil se sanean', () => {
  const a = sanear({ perfiles: [{ nombre: 'P', teclas: [{ tipo: 'toque', tecla: '; rm', x: 500, y: -3 }, { tipo: 'otro' }, { tipo: 'mira', sx: 900 }] }] });
  assert.deepEqual(a.perfiles[0].teclas.map((k) => k.tipo), ['toque', 'mira']);
  assert.equal(a.perfiles[0].teclas[0].tecla, ''); assert.equal(a.perfiles[0].teclas[0].x, 100); assert.equal(a.perfiles[0].teclas[1].sx, 200);
});
test('los atajos se sanean y no pueden repetirse', () => {
  const base = sanear({});
  assert.deepEqual([base.atajoTeclas, base.atajoEditar, base.atajoVolver, base.atajoTerminar, base.modScrcpy], ['F1', 'F2', 'F8', 'F10', 'lalt,lsuper']);
  assert.equal(sanear({ atajoEditar: 'F1' }, base).atajoEditar, 'F2');
  assert.equal(sanear({ atajoVolver: 'KeyF' }, base).atajoVolver, 'F8');
  assert.equal(sanear({ atajoVolver: 'Insert', atajoTeclas: 'KeyH' }, base).atajoVolver, 'Insert');
  const repetido = sanear({ atajoTerminar: 'F8' }, sanear({ atajoTeclas: 'F3' }));
  assert.deepEqual([repetido.atajoTeclas, repetido.atajoVolver, repetido.atajoTerminar], ['F3', 'F8', 'F10']);
  assert.equal(sanear({ modScrcpy: 'x; calc' }).modScrcpy, 'lalt,lsuper');
});
test('las macros se sanean', () => {
  const a = sanear({ perfiles: [{ nombre: 'P', teclas: [{ tipo: 'macro', tecla: 'KeyE', x: 10, y: 20, modo: 'raro', pausa: 5, repetir: 'sí', puntos: [{ x: 500, y: 3 }, null, 'x', { x: 1, y: 2 }] }] }] });
  assert.deepEqual(a.perfiles[0].teclas[0], { tipo: 'macro', nombre: 'Botón', x: 10, y: 20, tecla: 'KeyE', modo: 'juntos', pausa: 20, repetir: false, puntos: [{ x: 100, y: 3 }, { x: 1, y: 2 }] });
  const muchos = sanear({ perfiles: [{ teclas: [{ tipo: 'macro', modo: 'secuencia', repetir: true, puntos: Array.from({ length: 80 }, () => ({ x: 1, y: 1 })) }] }] });
  assert.equal(muchos.perfiles[0].teclas[0].puntos.length, 30); assert.equal(muchos.perfiles[0].teclas[0].repetir, true);
});
test('cada modo se reconoce', () => {
  for (const m of Object.keys(MODOS)) assert.equal(modoActual(sanear(MODOS[m])), m);
});
test('argumentos para la app de teclas', () => {
  const r = argumentos(sanear({}), { serial: 'ABC', sdk: 34 });
  assert.ok(argumentos(sanear({ modScrcpy: 'rctrl' }), { serial: 'A' }).includes('--shortcut-mod=rctrl'));
  for (const x of ['--serial=ABC', '--shortcut-mod=lalt,lsuper', '--max-size=1920', '--video-codec=h264', '--video-bit-rate=18M', '--keyboard=uhid', '--mouse=uhid', '--stay-awake', '--audio-codec=opus', '--audio-bit-rate=128K']) assert.ok(r.includes(x), x);
  // La pantalla del celular solo se apaga si se pide, y cambiar de calidad no la toca.
  assert.ok(!r.includes('--turn-screen-off')); assert.ok(argumentos(sanear({ pantallaOff: true }), { serial: 'A' }).includes('--turn-screen-off'));
  for (const m of Object.values(MODOS)) for (const v of [true, false]) assert.equal(sanear(m, sanear({ pantallaOff: v })).pantallaOff, v);
  assert.ok(argumentos(sanear({ fps: '60' }), { serial: 'A' }).includes('--max-fps=60'));
  assert.ok(!r.some((x) => x.startsWith('--record') || x.startsWith('--max-fps') || x.startsWith('--video-buffer') || x === '--no-audio'));
});
test('argumentos según el celular y el modo de control', () => {
  assert.ok(argumentos(sanear({}), { serial: 'A', sdk: 29 }).includes('--no-audio'));
  assert.ok(!argumentos(sanear({ duplicar: true }), { serial: 'A', sdk: 31 }).includes('--audio-dup'));
  assert.ok(argumentos(sanear({ duplicar: true }), { serial: 'A', sdk: 33 }).includes('--audio-dup'));
  const propio = argumentos(sanear({ control: 'propio', ventana: 'completa', tam: '0', mando: true }), { serial: 'A', rect: { x: 1, y: 2, width: 30, height: 40 }, grabarEn: 'p.mkv' });
  for (const x of ['--window-borderless', '--window-x=1', '--window-height=40', '--gamepad=uhid', '--record=p.mkv']) assert.ok(propio.includes(x), x);
  const completa = argumentos(sanear({ control: 'propio' }), { serial: 'A', rect: { x: 1920, y: 0, width: 9, height: 9, completa: true } });
  assert.ok(completa.includes('--fullscreen') && completa.includes('--window-x=1920'));
  assert.ok(!completa.some((x) => x === '--window-borderless' || x.startsWith('--window-width')));
  assert.ok(propio.includes('--keyboard=disabled') && propio.includes('--mouse=disabled'));
  assert.ok(!propio.some((x) => x === '--keyboard=uhid' || x === '--fullscreen' || x.startsWith('--max-size')));
});
test('línea para cmd', () => {
  assert.equal(lineaCmd('C:\\Users\\Ana María\\scrcpy.exe', ['--serial=AB', '--record=p & q.mkv']), '""C:\\Users\\Ana María\\scrcpy.exe" "--serial=AB" "--record=p & q.mkv""');
  assert.throws(() => lineaCmd('a', ['x" & calc']));
});
test('lectura de la salida de scrcpy', () => {
  assert.equal(leerFps('INFO: 61 fps (+2 frames skipped)'), 61);
  assert.equal(leerFps('INFO: 59 fps'), 59); assert.equal(leerFps('INFO: Renderer: direct3d'), null);
  assert.match(explicar('ERROR: Device is unauthorized'), /permiso/);
  assert.match(explicar('ERROR: algo raro'), /algo raro/);
  assert.match(explicar('INFO: Video codec: h264\nINFO: uhid keyboard\n'), /se cerró/);
  assert.match(explicar('INFO: x\nERROR: Could not create default video encoder for av1'), /códec/);
});
test('el video se encaja con su proporción', () => {
  assert.deepEqual(encajar({ width: 1920, height: 1080 }, 2400, 1080), { x: 0, y: 108, width: 1920, height: 864 });
  assert.deepEqual(encajar({ width: 1000, height: 1000 }, 1080, 2400), { x: 275, y: 0, width: 450, height: 1000 });
});
test('mensaje de toque de 32 bytes', () => {
  const b = toque(0, 7, 1200, 540, 2400, 1080);
  assert.equal(b.length, 32); assert.equal(b[0], 2); assert.equal(b[1], 0);
  assert.equal(b.readBigUInt64BE(2), 7n); assert.equal(b.readInt32BE(10), 1200); assert.equal(b.readInt32BE(14), 540);
  assert.equal(b.readUInt16BE(18), 2400); assert.equal(b.readUInt16BE(22), 0xffff);
  assert.equal(toque(1, 7, 0, 0, 1, 1).readUInt16BE(22), 0);
});
test('el guardián de dedos nunca deja pasar una secuencia sin sentido', () => {
  const d = crearDedos(); const p = (accion, id) => d.paso(accion, id, {});
  assert.equal(p(1, 5), null, 'levantar un dedo que no estaba apoyado');
  assert.equal(p(2, 5), null, 'mover un dedo que no estaba apoyado');
  assert.equal(p(0, 5), 0);
  assert.equal(p(0, 5), 2, 'apoyar dos veces es un movimiento');
  assert.equal(p(2, 5), 2);
  assert.equal(p(1, 5), 1);
  assert.equal(p(1, 5), null, 'levantar dos veces');
  for (let i = 0; i < 10; i++) assert.equal(p(0, 100 + i), 0);
  assert.equal(p(0, 999), null, 'más dedos de los que admite el celular');
  assert.equal(p(1, 999), null);
  assert.equal(d.apoyados.size, 10);
});
test('lectura de ADB', () => {
  const lista = adb.leerDispositivos('List of devices attached\nR58M12ABC\tdevice product:x model:SM_A525M device:a transport_id:1\n192.168.1.20:5555\tdevice model:Pixel_7\nXYZ\tunauthorized transport_id:3\n\n');
  assert.deepEqual(lista.map((d) => [d.serial, d.estado, d.wifi]), [['R58M12ABC', 'listo', false], ['192.168.1.20:5555', 'listo', true], ['XYZ', 'permiso', false]]);
  assert.equal(lista[0].modelo, 'SM A525M');
  assert.deepEqual(adb.leerBateria('  level: 78\n  temperature: 371\n'), { nivel: 78, temp: 37.1 });
  assert.deepEqual(adb.leerInfo('samsung\nSM-A525M\n14\n34\nPhysical size: 1080x2400\n'), { marca: 'samsung', modelo: 'SM-A525M', android: '14', sdk: 34, ancho: 1080, alto: 2400 });
  assert.deepEqual(adb.leerTamano('  init=1080x2400 440dpi cur=2400x1080 app=2400x1080'), { ancho: 2400, alto: 1080 });
  assert.equal(adb.leerInfo('x\ny\n14\n34\nPhysical size: 1440x3200\nOverride size: 1080x2400\n').ancho, 1080);
});
test('el tamaño para los toques es el de la pantalla real, no el de la copia de scrcpy', () => {
  const real = { ancho: 1080, alto: 2400 };
  // scrcpy añade una pantalla interna del tamaño del video; puede salir antes o después de la principal.
  const copiaAntes = '  Display: mDisplayId=7\n    init=1280x576 160dpi cur=1280x576 app=1280x576\n  Display: mDisplayId=0\n    init=1080x2400 440dpi cur=2400x1080 app=2400x1080\n';
  const copiaDespues = '  Display: mDisplayId=0\n    init=1080x2400 440dpi cur=2400x1080\n  Display: mDisplayId=7\n    init=1280x576 cur=1280x576\n';
  assert.deepEqual(adb.leerTamano(copiaAntes, real), { ancho: 2400, alto: 1080 });
  assert.deepEqual(adb.leerTamano(copiaDespues, real), { ancho: 2400, alto: 1080 });
  // Aunque solo se viera la copia, se usan las medidas reales con su mismo giro.
  assert.deepEqual(adb.leerTamano('    init=1280x576 cur=1280x576\n', real), { ancho: 2400, alto: 1080 });
  assert.deepEqual(adb.leerTamano('  Display: mDisplayId=0\n    cur=1080x2400\n', real), { ancho: 1080, alto: 2400 });
  assert.deepEqual(adb.leerTamano('  Display: mDisplayId=0\n    cur=1600x720\n', null), { ancho: 1600, alto: 720 });
  assert.equal(adb.leerTamano('nada', real), null);
  assert.equal(adb.leerIp('    inet 192.168.1.33/24 brd 192.168.1.255 scope global wlan0'), '192.168.1.33');
  assert.deepEqual(adb.leerApps('package:com.zjx.ztezscreenshot\npackage:com.k2er.app\npackage:com.x\n').map((a) => a.id), ['k2er', 'gg']);
});
test('direcciones para Wi-Fi', () => {
  assert.equal(adb.ipValida('192.168.1.20'), '192.168.1.20:5555');
  assert.equal(adb.ipValida(' 10.0.0.5:4444 '), '10.0.0.5:4444');
  for (const mala of ['300.1.1.1', '1.2.3', 'a.b.c.d', '1.2.3.4; rm', '1.2.3.4:99999', '']) assert.equal(adb.ipValida(mala), '', mala);
});

test('activación del celular: se entiende lo que contesta el guion', () => {
  const { leerActivacion, leerApps } = require('../electron/adb');
  assert.deepEqual(leerActivacion(null, 'Mobilador USB activado. Ya puedes abrir la app en el celular.\n', ''), { bien: true, dicho: 'Mobilador USB activado. Ya puedes abrir la app en el celular.' });
  assert.equal(leerActivacion(new Error('exit 1'), 'Abre una vez la app Mobilador USB en el celular y vuelve a activar.\n', '').bien, false);
  assert.match(leerActivacion(new Error('exit 1'), '', "sh: can't open '/storage/emulated/0/Android/data/dev.luchodev.mobilador/files/activar.sh': No such file or directory").dicho, /Abre una vez la app/);
  assert.equal(leerActivacion(new Error('timeout'), '', '').bien, false);
  assert.equal(leerActivacion(null, 'cualquier otra cosa', '').bien, false);
  const apps = leerApps('package:dev.luchodev.mobilador\npackage:com.otra.dev.luchodev.mobilador.falsa\npackage:com.k2er.app\n');
  assert.deepEqual(apps.map((a) => [a.id, a.propia, a.paquete]), [['k2er', false, 'com.k2er.app'], ['mobilador', true, 'dev.luchodev.mobilador']]);
});

test('FPS bajos: se distinguen de una imagen quieta y se explica quién frena', () => {
  const { fpsBajos, explicarFps } = require('../electron/scrcpy'); const { leerFreno } = require('../electron/adb');
  assert.equal(fpsBajos([30, 31, 29, 30, 30, 28, 31, 30], 60), true);
  assert.equal(fpsBajos([58, 60, 59, 30, 60, 60, 59, 60], 60), false);
  assert.equal(fpsBajos([1, 0, 10, 10, 10, 2, 10, 10], 60), false, 'imagen quieta');
  assert.equal(fpsBajos([30, 30, 30, 30, 30, 30, 30, 30], 30), false, 'se pidieron 30');
  assert.equal(fpsBajos([30, 30], 60), false);
  assert.deepEqual(leerFreno('1\nThermal Status: 0\n'), { ahorro: true, calor: 0 });
  assert.deepEqual(leerFreno('0\r\nThermal Status: 3\r\n'), { ahorro: false, calor: 3 });
  assert.deepEqual(leerFreno('null\n'), { ahorro: false, calor: 0 });
  assert.match(explicarFps({ ahorro: true, calor: 3 }), /ahorro de batería/); assert.match(explicarFps({ calor: 2 }), /caliente/);
  assert.match(explicarFps({ calor: 0, saltados: 20 }), /la PC no llega/); assert.match(explicarFps({ calor: 0, saltados: 0, pantallaOff: true }), /dentro del propio juego.*pantalla/);
  const { sanear, MODOS } = require('../electron/ajustes');
  assert.equal(sanear({ fps: '45' }).fps, '0'); for (const m of Object.values(MODOS)) assert.ok(m.fps === '0' || Number(m.fps) >= 60);
});

test('la tecla maestra es una sola para todos los perfiles', () => {
  const { sanear } = require('../electron/ajustes');
  let a = sanear({ perfiles: [{ nombre: 'A', cursor: 'KeyQ', teclas: [] }, { nombre: 'B', cursor: 'KeyZ', teclas: [] }], perfil: 1 });
  assert.equal(a.teclaMaestra, 'KeyZ', 'al actualizar se conserva la del perfil en uso'); assert.ok(a.perfiles.every((p) => p.cursor === 'KeyZ'));
  a = sanear({ teclaMaestra: 'Mouse3' }, a); assert.ok(a.perfiles.every((p) => p.cursor === 'Mouse3'));
  const perfiles = structuredClone(a.perfiles); perfiles[0].cursor = 'CapsLock'; a = sanear({ perfiles }, a); assert.equal(a.teclaMaestra, 'CapsLock', 'cambiada desde el editor');
  for (const mala of ['Mouse0', 'F11', a.atajoEditar, '', 7]) assert.equal(sanear({ teclaMaestra: mala }, a).teclaMaestra, 'CapsLock');
  assert.equal(sanear({ perfil: 0 }, a).teclaMaestra, 'CapsLock'); assert.equal(sanear(JSON.parse(JSON.stringify(a))).teclaMaestra, 'CapsLock'); assert.equal(sanear({}).teclaMaestra, 'AltLeft');
});

test('adb directo: habla con su servidor sin lanzar programas', async () => {
  const net = require('node:net'); const { directo, leerPing, leerDispositivos } = require('../electron/adb'); const visto = [];
  const srv = net.createServer((s) => { let b = ''; s.on('error', () => {}); s.on('data', (d) => { b += d; for (;;) { const n = parseInt(b.slice(0, 4), 16); if (!(n > 0) || b.length < 4 + n) return; const q = b.slice(4, 4 + n); b = b.slice(4 + n); visto.push(q);
    if (q === 'host:devices-l') s.end('OKAY0043ABC123                 device product:x model:Mi_Phone transport_id:1\n'); else if (q.startsWith('host:transport:')) s.write(q.endsWith('MAL') ? 'FAIL0004nope' : 'OKAY'); else { s.write('OK'); setTimeout(() => s.end('AY64 bytes: time=38.6 ms\n'), 5); } } }); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); process.env.ANDROID_ADB_SERVER_PORT = String(srv.address().port);
  assert.equal(leerPing(await directo(['host:transport:ABC123', 'shell:ping'])), 39); assert.deepEqual(visto, ['host:transport:ABC123', 'shell:ping']);
  const [d] = leerDispositivos(`lista\n${(await directo(['host:devices-l'])).slice(4)}`); assert.equal(d.serial, 'ABC123'); assert.equal(d.modelo, 'Mi Phone');
  await assert.rejects(directo(['host:transport:MAL', 'shell:x'])); srv.close(); await assert.rejects(directo(['host:devices-l']));
  delete process.env.ANDROID_ADB_SERVER_PORT; assert.equal(leerPing('100% packet loss'), null);
});

test('controles nuevos: se guardan completos y con límites', () => {
  const { sanear } = require('../electron/ajustes');
  const t = sanear({ perfiles: [{ nombre: 'A', teclas: [{ tipo: 'deslizar', x: 50, y: 50, radio: 99, derecha: 'KeyK', arriba: '<x>' }, { tipo: 'zoom', x: 10, y: 10, acercar: 'KeyO' }, { tipo: 'repetido', x: 1, y: 1, tecla: 'KeyT', veces: 500 }, { tipo: 'libre', x: 1, y: 1, tecla: 'KeyV' }, { tipo: 'mira', x: 60, y: 40, invertir: true, arrastre: true }, { tipo: 'raro', x: 1, y: 1 }] }] }).perfiles[0].teclas;
  assert.equal(t.length, 5); assert.deepEqual([t[0].radio, t[0].derecha, t[0].arriba], [40, 'KeyK', '']); assert.deepEqual([t[1].radio, t[1].alejar], [14, '']); assert.equal(t[2].veces, 20); assert.equal(t[3].tecla, 'KeyV'); assert.equal(t[4].invertir, true); assert.ok(!('arrastre' in t[4]), 'el disparo no arrastra la cámara');
});

test('quien usaba un modo de antes pasa al mismo, ya nítido; lo hecho a mano no se toca', () => {
  const { sanear, ponerAlDia, modoActual, MODOS } = require('../electron/ajustes');
  assert.equal(modoActual(sanear(ponerAlDia({ tam: '1280', fps: '60', codec: 'h264', bitrate: 8 }))), 'medio'); assert.equal(modoActual(sanear(ponerAlDia({ tam: '1024', fps: '90', codec: 'h264', bitrate: 8, aespera: 30 }))), 'rapido');
  const mia = { tam: '1024', fps: '60', codec: 'h265', bitrate: 6 }; assert.deepEqual(ponerAlDia(mia), { ...mia, pantallaOff: false });
  assert.deepEqual(ponerAlDia({ calidad: 2, tam: '1920', fps: '120', codec: 'h264', bitrate: 12 }), { calidad: 2, tam: '1920', fps: '0', codec: 'h264', bitrate: 12, pantallaOff: false });
  const nueva = sanear({ fps: '120' }); assert.equal(ponerAlDia(nueva), nueva, 'lo que elija después se respeta');
  const guardado = sanear({ ...MODOS.frio, tam: '1024', bitrate: 4 }); assert.equal(sanear(ponerAlDia(guardado)).tam, '1024', 'una vez al día, no se vuelve a cambiar');
  assert.equal(modoActual(sanear({})), 'medio'); for (const m of ['medio', 'rapido']) assert.ok(Number(MODOS[m].tam) >= 1600);
});
