'use strict';
// Prueba del motor nativo en un Windows de verdad: se pulsa y se mueve con las funciones de Windows y se mide lo que sale.
//   npm run motor && node test/windows/motor.cjs
// Se hace dos veces: como con el receptor propio (saluda con un 3) y como con el de scrcpy, que es el de reserva.
const net = require('node:net'), path = require('node:path');
const { spawn } = require('node:child_process');
const EXE = path.join(__dirname, '..', '..', 'vendor', 'motor', 'motor.exe');
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const DE_SCRCPY = process.argv[2] === 'scrcpy', SALUDO = DE_SCRCPY ? 0 : 3, FINO = DE_SCRCPY ? 1 : 256, CAMARA = 3;
let mal = 0;
const ver = (que, bien, dato = '') => { if (!bien) mal++; console.log(bien ? 'ok   ' : 'FALLA', que, dato); };
setTimeout(() => { console.error('FALLO: demasiado tiempo'); process.exit(1); }, 150000).unref();

// Mueve el mouse desde otro proceso, a un ritmo dado, o pulsa teclas por su sitio en el teclado (scan code).
const otro = (codigo) => new Promise((ok) => spawn(process.execPath, ['-e', `const u=require(${JSON.stringify(require.resolve('koffi'))}).load('user32.dll');${codigo}`], { stdio: 'inherit' }).on('exit', ok));
const mover = (dx, veces, hz) => otro(`const f=u.func('void mouse_event(uint32_t q,int32_t x,int32_t y,uint32_t d,uintptr_t e)');let n=0,t=performance.now();while(n<${veces})if(performance.now()-t>=n*${1000 / hz}){f(1,${dx},0,0,0);n++;}`);
const boton = (baja, sube, dato) => otro(`const f=u.func('void mouse_event(uint32_t q,int32_t x,int32_t y,uint32_t d,uintptr_t e)');f(${baja},0,0,${dato},0);const t=performance.now();while(performance.now()-t<60);f(${sube},0,0,${dato},0);`);
const teclas = (lista) => otro(`const f=u.func('void keybd_event(uint8_t v,uint8_t s,uint32_t q,uintptr_t e)');const m=u.func('uint32_t MapVirtualKeyW(uint32_t c,uint32_t t)');for(const [s,a] of ${JSON.stringify(lista)}){f(m(s,1),s,a?0:2,0);const t=performance.now();while(performance.now()-t<60);}`);

(async () => {
  let b = Buffer.alloc(0), horas = [], medidas = null, dicho = '';
  const servidor = net.createServer((s) => { s.setNoDelay(true); s.write(Buffer.from([SALUDO])); s.on('data', (d) => { b = Buffer.concat([b, d]); horas.push(performance.now()); }); s.on('error', () => {}); });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const p = spawn(EXE, [String(servidor.address().port)]);
  p.stdout.on('data', (d) => { dicho += d; const m = [...dicho.matchAll(/medidas (\{.*\})/g)].at(-1); if (m) medidas = JSON.parse(m[1]); });
  const orden = (...l) => p.stdin.write(l.join('\n') + '\n');
  const toques = () => { const r = []; for (let i = 0; i + 32 <= b.length; i += 32) r.push({ a: b[i + 1] === CAMARA ? 2 : b[i + 1], id: Number(b.readBigUInt64BE(i + 2)), x: b.readInt32BE(i + 10) / FINO, y: b.readInt32BE(i + 14) / FINO }); return r; };
  const perfil = (hz) => orden('pantalla 2400 1080', 'reservadas F1', `perfil 2.2222 60 ${hz}`, 'c 7 40 50 50 10 50 50 8 80 0 0 0 - - - - - - -', 'c 4 80 15 70 11 0 0 8 80 0 0 0 - KeyW KeyS KeyA KeyD - -', 'c 0 120 30 30 10 0 0 8 80 0 0 0 F1 - - - - - -', 'c 0 160 40 30 10 0 0 8 80 0 0 0 Space - - - - - -', 'c 0 200 50 30 10 0 0 8 80 0 0 0 Mouse3 - - - - - -', 'c 0 240 60 30 10 0 0 8 80 0 0 0 Mouse4 - - - - - -', 'c 0 280 70 30 10 0 0 8 80 0 0 0 Mouse1 - - - - - -', 'fin');
  console.log(`\n== ${DE_SCRCPY ? 'con el receptor de scrcpy' : 'con el receptor propio'}`);
  console.log('nota  Windows', require('node:os').release(), require('node:os').version());
  await esperar(600); ver('conecta', dicho.includes('listo'), dicho.trim());
  perfil(250); orden('ventana 0', 'juego 1'); await esperar(200);

  await teclas([[0x11, 1], [0x11, 0], [0x39, 1], [0x39, 0], [0x3b, 1], [0x3b, 0]]); await esperar(250);
  let t = toques();
  ver('teclado: W mueve la palanca', t.some((q) => q.id === 80 && q.a === 0) && t.some((q) => q.id === 80 && q.a === 2 && q.y < 700) && t.filter((q) => q.id === 80).at(-1)?.a === 1);
  ver('teclado: Espacio toca su botón', t.filter((q) => q.id === 160).map((q) => q.a).join() === '0,1');
  ver('teclado: un atajo de la app no llega al juego', !t.some((q) => q.id === 120));

  // Los botones de más del mouse, con el cursor libre y apuntando: cada uno toca solo su control.
  for (const mira of [0, 1]) {
    orden(`mira ${mira}`); await esperar(60); b = Buffer.alloc(0);
    for (const [nombre, id, baja, sube, dato] of [['lateral 1', 200, 0x80, 0x100, 1], ['lateral 2', 240, 0x80, 0x100, 2], ['rueda', 280, 0x20, 0x40, 0]]) {
      b = Buffer.alloc(0); await boton(baja, sube, dato); await esperar(120);
      const q = toques().filter((k) => k.id >= 200);
      ver(`mouse: ${nombre}, ${mira ? 'apuntando' : 'con el cursor'}`, q.length === 2 && q.every((k) => k.id === id) && q.map((k) => k.a).join() === '0,1', q.map((k) => `${k.id}:${k.a}`).join(' '));
    }
  }
  orden('mira 0');

  for (const [hz, envio] of [[125, 125], [500, 250], [1000, 125], [1000, 250], [1000, 1000]]) {
    perfil(envio); orden('mira 1'); await esperar(150); b = Buffer.alloc(0); horas = [];
    const n = Math.round(hz * 1.5);
    orden('medidas'); await esperar(60); const base = medidas.cuentas, avisos = medidas.avisos;
    await mover(3, n, hz); await esperar(120); orden('medidas'); await esperar(80);
    const h = horas.slice(1).map((x, i) => x - horas[i]).sort((x, y) => x - y), q = (f) => h[Math.floor(h.length * f)]?.toFixed(1);
    let recorrido = 0; const dedos = new Map(); for (const k of toques()) { if (k.a === 2) recorrido += k.x - dedos.get(k.id); if (k.a === 1) dedos.delete(k.id); else dedos.set(k.id, k.x + (k.a === 0 ? 12 : 0)); }
    // Los 12 píxeles del apoyo son el arranque, que el juego ignora.
    ver(`mouse a ${hz} Hz, envío a ${envio} Hz: no se pierde nada`, medidas.cuentas - base === 3 * n && Math.abs(recorrido - 3 * n * 2.4) < 12, `${medidas.cuentas - base} de ${3 * n}; giro ${recorrido} de ${3 * n * 2.4}`);
    ver('   del aviso al envío: menos de 2 ms en el 99 %', medidas.envio99 < 2, `mitad ${medidas.envio50} ms, 99 % ${medidas.envio99} ms; entre envíos: mitad ${q(0.5)} ms, 95 % ${q(0.95)} ms; Windows entregó ${medidas.avisos - avisos} avisos de ${n}`);
    orden('mira 0'); await esperar(60);
  }
  // Con la CPU ocupada a propósito, el ritmo no puede cambiar mucho.
  perfil(250); orden('mira 1'); await esperar(100); horas = [];
  const carga = Array.from({ length: require('node:os').cpus().length }, () => spawn(process.execPath, ['-e', 'const t=Date.now();while(Date.now()-t<3000);']));
  await mover(3, 1000, 500); const h = horas.slice(1).map((x, i) => x - horas[i]).sort((x, y) => x - y); console.log('nota  con la CPU al 100 %: entre envíos, mitad', h[h.length >> 1]?.toFixed(1), 'ms, 95 %', h[Math.floor(h.length * .95)]?.toFixed(1), 'ms');
  carga.forEach((c) => c.kill());

  b = Buffer.alloc(0); orden('ventana 1'); await teclas([[0x11, 1], [0x11, 0]]); await mover(3, 50, 500); await esperar(100);
  ver('con otra ventana delante no se envía nada nuevo', !toques().some((q) => q.a === 0), String(toques().length));
  orden('ventana 0', 'juego 0'); await esperar(100); b = Buffer.alloc(0); await teclas([[0x11, 1], [0x11, 0]]); ver('apagado no escucha', b.length === 0);
  orden('juego 1', 'mira 1', 'tecla Space 1'); await esperar(100); const fin = new Promise((r) => p.on('exit', r)); p.stdin.end(); await fin; await esperar(50);
  const abiertos = new Set(); for (const q of toques()) if (q.a === 1) abiertos.delete(q.id); else abiertos.add(q.id);
  ver('si la app se cierra, levanta los dedos', abiertos.size === 0 && toques().some((q) => q.id === 160));
  if (!DE_SCRCPY) mal += await new Promise((r) => spawn(process.execPath, [__filename, 'scrcpy'], { stdio: 'inherit' }).on('exit', r));
  process.exit(mal ? 1 : 0);
})().catch((e) => { console.error('FALLO', e); process.exit(1); });
