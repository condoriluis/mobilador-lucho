'use strict';
// El motor nativo: el núcleo con un reloj inventado y el programa entero contra un celular de mentira.
const test = require('node:test');
const assert = require('node:assert');
const net = require('node:net'), os = require('node:os'), fs = require('node:fs'), path = require('node:path');
const { execFileSync, spawn, spawnSync } = require('node:child_process');

const aqui = path.join(__dirname, '..', 'motor'), win = process.platform === 'win32', fin = win ? '.exe' : '';
const sinGcc = spawnSync('gcc', ['--version']).status !== 0 && 'hace falta gcc';
const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'motor-'));
test.after(() => fs.rmSync(carpeta, { recursive: true, force: true }));
const compilar = (nombre, fuentes) => {
  const salida = path.join(carpeta, nombre + fin);
  execFileSync('gcc', ['-O2', '-Wall', ...fuentes.map((f) => path.join(aqui, f)), '-o', salida, ...(win ? ['-lws2_32', '-lwinmm'] : []), '-lm'], { stdio: 'pipe' });
  return salida;
};
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

test('motor: el núcleo', { skip: sinGcc }, () => {
  const r = spawnSync(compilar('prueba', ['prueba.c', 'nucleo.c']), { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout.split('\n').filter((l) => l.startsWith('FALLA')).join('\n'));
});

test('motor: el programa envía los toques y levanta los dedos al irse', { skip: sinGcc }, async () => {
  const exe = compilar('motor', ['motor.c', 'nucleo.c']);
  for (const [manera, saludo] of [['salir', 0], ['entrada cerrada', 0], ['salir', 3]]) { // 3: el receptor propio, con 1/256 de píxel y hora
    const px = saludo ? 256 : 1; let antes = 0n;
    const trozos = [];
    const servidor = net.createServer((s) => { s.write(Buffer.from([saludo])); s.on('data', (d) => trozos.push(d)); s.on('error', () => {}); });
    await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
    const p = spawn(exe, [String(servidor.address().port)]); let dicho = '';
    p.stdout.on('data', (d) => { dicho += d; });
    const cerrado = new Promise((r) => p.on('exit', r));
    while (!dicho.includes('listo')) await esperar(10);
    p.stdin.write('pantalla 2400 1080\nreservadas F1\nperfil 2.2222 60 250\nc 7 40 66 45 10 50 50 8 80 0 0 0 - - - - - - -\nc 0 80 82 68 10 50 50 8 80 0 0 0 Mouse0 - - - - - -\nc 0 120 20 20 10 50 50 8 80 0 0 0 F1 - - - - - -\nfin\n');
    p.stdin.write('tecla F1 1\nmira 1\ntecla Mouse0 1\n');
    for (let i = 0; i < 50; i++) { p.stdin.write('mouse 5 0\n'); await esperar(4); }
    p.stdin.write('t 0 999999 0.5 0.25\nmedidas\n');
    await esperar(60);
    if (manera === 'salir') p.stdin.write('salir\n'); else p.stdin.end();
    await cerrado; await esperar(30); servidor.close();
    const b = Buffer.concat(trozos), dedos = new Map(); let recorrido = 0;
    assert.equal(b.length % 32, 0);
    for (let i = 0; i < b.length; i += 32) {
      const a = b[i + 1] === 3 ? 2 : b[i + 1], id = Number(b.readBigUInt64BE(i + 2)), x = b.readInt32BE(i + 10) / px, hora = b.readBigUInt64BE(i + 24);
      if (b[i + 1] === 3) { assert.ok(hora >= antes && antes >= 0n, 'la hora de la cámara no vuelve atrás'); antes = hora; assert.equal(b.readInt32BE(i + 18), 4000); }
      if (!saludo) { assert.equal(hora, 0n); assert.equal(b.readUInt16BE(i + 18), 2400); assert.equal(b.readUInt16BE(i + 20), 1080); }
      assert.equal(b[i], saludo ? 3 : 2);
      assert.equal(a === 0, !dedos.has(id), 'apoyar, mover y levantar en orden');
      if (a === 2 && id < 80) recorrido += x - dedos.get(id);
      if (a === 1) dedos.delete(id); else dedos.set(id, x);
      if (id === 999999) assert.equal(x, 1200);
      assert.notEqual(id, 120, 'un atajo de la app no llega al juego');
    }
    assert.equal(dedos.size, 0, 'no queda ningún dedo apoyado');
    assert.equal(Math.round(recorrido * 10) / 10, 612, '250 cuentas son el 25 % de la pantalla, más los 12 píxeles del arranque');
    const m = JSON.parse(/medidas (.*)/.exec(dicho)[1]);
    assert.equal(m.avisos, 50); assert.match(dicho, /cerrado/);
  }
});
