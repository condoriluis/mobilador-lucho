'use strict';
// El receptor del celular, entero, con un Android de mentira (receptor/falso) que escribe lo que recibiría el juego.
const test = require('node:test');
const assert = require('node:assert');
const net = require('node:net'), os = require('node:os'), fs = require('node:fs'), path = require('node:path');
const { execFileSync, spawn, spawnSync } = require('node:child_process');
const { toque } = require('../electron/scrcpy');

// El receptor solo corre en el celular, que es un Linux: en Windows los relojes de Java son otros y no dirían nada.
const sinJava = process.platform === 'win32' ? 'es del celular' : spawnSync('javac', ['-version']).status !== 0 && 'hace falta Java';
const raiz = path.join(__dirname, '..', 'receptor'), clases = fs.mkdtempSync(path.join(os.tmpdir(), 'receptor-'));
test.after(() => fs.rmSync(clases, { recursive: true, force: true }));
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Arranca el receptor, le manda los mensajes a su hora (un número es una espera) y devuelve lo que llegó al juego. */
async function jugar(mensajes) {
  if (!fs.existsSync(path.join(clases, 'lcz'))) execFileSync('javac', ['-encoding', 'UTF-8', '-sourcepath', `src${path.delimiter}falso`, '-d', clases, 'src/lcz/Toques.java', 'falso/android/hardware/input/InputManager.java'], { cwd: raiz, stdio: 'pipe' });
  const puerto = await new Promise((ok) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => ok(p)); }); });
  const p = spawn('java', ['-cp', clases, 'lcz.Toques', String(puerto)]); let dicho = '';
  const fin = new Promise((r) => p.on('close', r));
  p.stdout.on('data', (d) => { dicho += d; }); p.stderr.on('data', (d) => { dicho += d; });
  let s = null;
  for (let i = 0; i < 100 && !s; i++) { s = await new Promise((ok) => { const c = net.connect(puerto, '127.0.0.1', () => ok(c)); c.on('error', () => ok(null)); }); if (!s) await esperar(50); }
  assert.equal((await new Promise((r) => s.once('data', r)))[0], 3, 'saluda diciendo qué entiende'); s.setNoDelay(true);
  for (const m of mensajes) if (typeof m === 'number') await esperar(m); else s.write(m);
  s.end(); await fin;
  return dicho.split('\n').filter((l) => l.startsWith('e ')).map((l) => { const [, apoyado, hora, accion, ...d] = l.trim().split(' '); return { apoyado: +apoyado, hora: +hora, accion: +accion, dedos: d.map((x) => x.split(':').map(Number)) }; });
}
const a = (accion, id, x, y, us) => { const b = toque(accion, id, x, y, 2400, 1080, true); if (us !== undefined) b.writeBigUInt64BE(BigInt(us), 24); return b; };

test('receptor: dedos, decimales y fin', { skip: sinJava }, async () => {
  const r = await jugar([a(0, 40, 100.25, 50), a(0, 80, 1900, 700), a(2, 40, -300.5, 50.75), a(1, 40, -300.5, 50.75), a(0, 120, 5, 5), a(1, 999, 1, 1), a(2, 998, 1, 1)]);
  assert.deepEqual(r.map((e) => e.accion), [0, 5 | 256, 2, 6, 5 | 256, 6 | 256, 1], 'apoyar, segundo dedo, mover, levantar, y al cortarse no queda ninguno');
  assert.deepEqual(r[0].dedos, [[0, 100.25, 50]]); assert.deepEqual(r[2].dedos, [[0, -300.5, 50.75], [1, 1900, 700]]);
  assert.deepEqual(r[4].dedos.map((d) => d[0]), [1, 0], 'el número libre se reutiliza y el del otro dedo no cambia');
});

test('receptor: los retrasos del cable no cambian la hora del movimiento', { skip: sinJava }, async () => {
  // El mouse se movió cada 4 ms exactos, pero llegan de tres en tres.
  const m = [a(0, 40, 0, 0, 1000000)]; for (let i = 1; i <= 90; i++) { m.push(a(2, 40, i, 0, 1000000 + i * 4000)); if (i % 3 === 0) m.push(12); }
  const r = (await jugar(m)).filter((e) => e.accion === 2).slice(30), pasos = r.slice(1).map((e, i) => e.hora - r[i].hora);
  assert.ok(pasos.every((p) => p >= 3 && p <= 5), `cada 4 ms, no ${pasos.join(' ')}`);
});

test('receptor: reparte la cámara a ritmo parejo y entrega todo el giro', { skip: sinJava }, async () => {
  const camara = (x, us) => { const b = a(3, 40, x, 50, us); b.writeInt32BE(4000, 18); return b; };
  const m = [a(0, 40, 0, 50, 1000000)]; for (let i = 1; i <= 250; i++) { m.push(camara(i * 2, 1000000 + i * 2000)); if (i % 3 === 0) m.push(6); }
  m.push(60, a(1, 40, 500, 50));
  const r = await jugar(m), mueve = r.filter((e) => e.accion === 2);
  assert.equal(mueve.at(-1).dedos[0][1], 500, 'llega hasta el último sitio'); assert.equal(r.at(-1).accion, 1);
  assert.ok(mueve.every((e, i) => !i || (e.dedos[0][1] > mueve[i - 1].dedos[0][1] && e.hora >= mueve[i - 1].hora)), 'nunca retrocede');
  assert.ok(mueve.length > 60 && mueve.length < 180, `cerca de un toque cada 4 ms, aun con la PC ocupada: ${mueve.length}`);
});
