// Prueba la lógica del servicio en Linux: se compila en modo de prueba, se le dan teclas y movimientos por la entrada
// estándar y se comprueba que los toques que saldrían hacia el celular son los correctos y siempre tienen sentido.
//   gcc -O2 -DPRUEBA -o /tmp/mobilador-prueba mobilador.c && node prueba.mjs /tmp/mobilador-prueba
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const programa = process.argv[2];
const W = 17, A = 30, S = 31, D = 32, F = 33, E = 18, V = 47, ALT = 56, CLIC = 272, RUEDA_ARRIBA = 0x2f0;
const PERFIL = ['PANTALLA 2400 1080', 'PERFIL 6',
  `T 0.64 0.58 ${F}`, `P 0.15 0.70 0.11 ${W} ${S} ${A} ${D}`, 'M 0.64 0.40 50 45 0',
  `C 0.50 0.50 ${E} 0 80 0 1 0.56 0.50`, `C 0.30 0.30 ${V} 1 60 1 2 0.35 0.30 0.40 0.30`, `T 0.84 0.66 ${CLIC}`, `T 0.61 0.90 ${RUEDA_ARRIBA}`];
PERFIL[1] = 'PERFIL 7';

function correr(lineas) {
  const r = spawnSync(programa, { input: [...PERFIL, ...lineas].join('\n') + '\n', encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const toques = [], avisos = [], apoyados = new Map(); let max = 0;
  for (const l of r.stdout.trim().split('\n')) {
    if (l.startsWith('#')) { avisos.push(l.slice(2)); continue; }
    const b = Buffer.from(l, 'hex');
    assert.equal(b.length, 32); assert.equal(b[0], 2);
    const t = { a: ['v', '^', '~'][b[1]], id: Number(b.readBigUInt64BE(2)), x: b.readInt32BE(10), y: b.readInt32BE(14) };
    // La secuencia siempre tiene sentido.
    if (t.a === 'v') assert.ok(!apoyados.has(t.id), `apoyar repetido ${t.id}`); else assert.ok(apoyados.has(t.id), `${t.a} sin apoyar ${t.id}`);
    if (t.a === '^') apoyados.delete(t.id); else apoyados.set(t.id, t);
    max = Math.max(max, apoyados.size);
    assert.ok(max <= 10); assert.ok(t.x >= 0 && t.x <= 2400 && t.y >= 0 && t.y <= 2400);
    toques.push(t);
  }
  return { toques, avisos, quedan: [...apoyados.keys()], texto: toques.map((t) => `${t.a}${t.id}@${t.x},${t.y}`).join(' ') };
}
const prueba = (nombre, fn) => { fn(); console.log('ok', nombre); };

prueba('sin activar no se toca nada', () => { assert.equal(correr([`K ${F} 1`, `K ${F} 0`]).toques.length, 0); });
prueba('una tecla toca su botón', () => { assert.equal(correr(['ACTIVO 1', `K ${F} 1`, `K ${F} 0`]).texto, 'v40@1536,626 ^40@1536,626'); });
prueba('la repetición de una tecla no vuelve a tocar', () => { assert.equal(correr(['ACTIVO 1', `K ${F} 1`, `K ${F} 1`, `K ${F} 0`, `K ${F} 0`]).toques.length, 2); });
prueba('la palanca arranca en tres pasos y sigue la dirección', () => {
  const r = correr(['ACTIVO 1', `K ${W} 1`, 'D 60', `K ${D} 1`, 'D 20', `K ${W} 0`, 'D 20', `K ${D} 0`]);
  const p = r.toques.filter((t) => t.id === 80);
  assert.deepEqual(p.map((t) => t.a).join(''), 'v~~~~~^');
  assert.deepEqual([p[0].x, p[0].y], [360, 756]);
  assert.ok(p[1].y < 756 && p[2].y < p[1].y && p[3].y < p[2].y, 'sube poco a poco');
  assert.deepEqual([p[3].x, p[3].y], [360, 637]);       // arriba del todo: 11 % del alto
  assert.ok(p[4].x > 360 && p[4].y > 637);              // diagonal arriba-derecha
  assert.deepEqual([p[5].x, p[5].y], [479, 756]);       // derecha
  assert.equal(r.quedan.length, 0);
});
prueba('toques muy rápidos de dirección no se pisan', () => {
  const l = ['ACTIVO 1']; for (let i = 0; i < 15; i++) l.push(`K ${A} 1`, `D ${i % 3 ? 3 : 12}`, `K ${A} 0`, `D ${i % 2 ? 2 : 10}`);
  assert.equal(correr(l).quedan.length, 0);
});
prueba('la mira sigue al mouse, se recentra con pausa y no pierde movimiento', () => {
  const l = ['ACTIVO 1', `K ${ALT} 1`, `K ${ALT} 0`]; for (let i = 0; i < 20; i++) l.push('R 8 2', 'D 2');
  const r = correr(l); const m = r.toques.filter((t) => t.id === 120);
  assert.ok(r.avisos.includes('MIRA 1') && r.avisos.includes('RESERVA_MOUSE 1'));
  assert.equal(m[0].a, 'v'); assert.ok(Math.abs(m[0].x - 1536) < 10 && Math.abs(m[0].y - 432) < 10);
  assert.equal(m.filter((t) => t.a === '~').length, 20, 'un envío por movimiento');
  assert.ok(Math.abs((m.at(-1).x - m[0].x) - 300) < 6, `160 cuentas son 300 px con 50 %: ${m.at(-1).x - m[0].x}`);
  for (let i = 2; i < m.length; i++) assert.ok(m[i].x >= m[i - 1].x);
  const l2 = ['ACTIVO 1', `K ${ALT} 1`, `K ${ALT} 0`]; for (let i = 0; i < 60; i++) l2.push('R 30 0', 'D 2'); l2.push('D 40');
  const z = correr(l2).toques.filter((t) => t.id === 120);
  assert.ok(z.filter((t) => t.a === '^').length >= 1, 'se recentra');
  const sube = z.findIndex((t) => t.a === '^'); assert.equal(z[sube + 1].a, 'v'); assert.ok(Math.abs(z[sube + 1].x - 1536) < 10);
  assert.ok(z.slice(sube + 2).some((t) => t.a === '~'), 'sigue girando después de volver');
});
prueba('los botones del mouse solo cuentan con la mira', () => {
  assert.equal(correr(['ACTIVO 1', `K ${CLIC} 1`, `K ${CLIC} 0`]).toques.length, 0, 'con cursor libre el mouse es de Android');
  const r = correr(['ACTIVO 1', `K ${ALT} 1`, `K ${ALT} 0`, `K ${CLIC} 1`, `K ${CLIC} 0`, 'W 1', 'D 80']);
  assert.ok(r.texto.includes('v240@2016,713 ^240@2016,713'), r.texto);
  assert.ok(r.texto.includes('v280@1464,972') && r.texto.includes('^280@1464,972'), 'la rueda da un pulso');
});
prueba('soltar la mira con botones pulsados no deja dedos', () => {
  const r = correr(['ACTIVO 1', `K ${ALT} 1`, `K ${ALT} 0`, `K ${CLIC} 1`, `K ${ALT} 1`, `K ${ALT} 0`]);
  assert.ok(r.avisos.includes('MIRA 0')); assert.equal(r.quedan.length, 0);
});
prueba('macro «todo a la vez»', () => { assert.equal(correr(['ACTIVO 1', `K ${E} 1`, 'D 30', `K ${E} 0`]).texto, 'v160@1200,540 v161@1344,540 ^160@1200,540 ^161@1344,540'); });
prueba('macro «uno tras otro» con repetición', () => {
  const r = correr(['ACTIVO 1', `K ${V} 1`, 'D 700', `K ${V} 0`, 'D 400']);
  const orden = r.toques.map((t) => `${t.a}${t.id}`).join(' ');
  assert.ok(orden.startsWith('v200 ^200 v201 ^201 v202 ^202 v200 ^200'), orden);
  assert.equal(r.quedan.length, 0);
});
prueba('macro: un toque corto completa la vuelta', () => { assert.equal(correr(['ACTIVO 1', `K ${V} 1`, 'D 5', `K ${V} 0`, 'D 500']).toques.length, 6); });
prueba('desactivar con todo pulsado levanta todos los dedos', () => {
  const r = correr(['ACTIVO 1', `K ${W} 1`, `K ${F} 1`, `K ${E} 1`, `K ${ALT} 1`, `K ${V} 1`, 'D 50', 'ACTIVO 0', 'D 300', `K ${F} 1`]);
  assert.equal(r.quedan.length, 0); assert.ok(r.avisos.includes('ACTIVO 0'));
});
prueba('cambiar de perfil o girar la pantalla con teclas pulsadas no deja dedos', () => {
  assert.equal(correr(['ACTIVO 1', `K ${W} 1`, `K ${F} 1`, 'D 40', 'PERFIL 1', `T 0.5 0.5 ${F}`, 'D 50']).quedan.length, 0);
  const r = correr(['ACTIVO 1', `K ${W} 1`, `K ${F} 1`, 'D 40', 'PANTALLA 1080 2400', `K ${F} 0`, `K ${F} 1`, `K ${F} 0`]);
  assert.equal(r.quedan.length, 0);
});
prueba('la captura de una tecla no la deja pasar al juego', () => {
  const r = correr(['ACTIVO 1', 'CAPTURA', `K ${F} 1`, `K ${F} 0`, `K ${F} 1`, `K ${F} 0`]);
  assert.ok(r.avisos.includes(`TECLA ${F}`)); assert.equal(r.toques.length, 2);
});
prueba('más de diez dedos a la vez no rompen nada', () => {
  const l = ['PERFIL 14']; for (let i = 0; i < 14; i++) l.push(`T 0.${10 + i} 0.5 ${2 + i}`); l.push('ACTIVO 1');
  for (let i = 0; i < 14; i++) l.push(`K ${2 + i} 1`); for (let i = 0; i < 14; i++) l.push(`K ${2 + i} 0`);
  const r = correr(l); assert.equal(r.quedan.length, 0); assert.equal(r.toques.filter((t) => t.a === 'v').length, 10);
});
prueba('órdenes mal formadas se ignoran', () => { assert.equal(correr(['PERFIL 3', 'T x y z', 'basura', `T 0.5 0.5 ${F}`, 'ACTIVO 1', 'PANTALLA -5 0', 'CURSOR', `K ${F} 1`, `K ${F} 0`, 'K 99999 1']).toques.length, 2); });
