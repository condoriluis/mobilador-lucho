// Prueba la lógica del servicio en Linux: se compila en modo de prueba, se le dan teclas y movimientos por la entrada
// estándar y se comprueba que los toques que saldrían hacia el celular son los correctos y siempre tienen sentido.
//   gcc -O2 -DPRUEBA -o /tmp/mobilador-prueba mobilador.c && node prueba.mjs /tmp/mobilador-prueba
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const programa = process.argv[2];
const W = 17, A = 30, S = 31, D = 32, F = 33, E = 18, V = 47, ALT = 56, CLIC = 272, RUEDA_ARRIBA = 0x2f0;
const PERFIL = ['PANTALLA 2400 1080', 'PERFIL 7',
  `T 0.64 0.58 ${F}`, `P 0.15 0.70 0.11 ${W} ${S} ${A} ${D}`, 'M 0.64 0.40 50 45 0',
  `C 0.50 0.50 ${E} 0 80 0 1 0.56 0.50`, `C 0.30 0.30 ${V} 1 60 1 2 0.35 0.30 0.40 0.30`, `T 0.84 0.66 ${CLIC}`, `T 0.61 0.90 ${RUEDA_ARRIBA}`];
PERFIL.push('MAESTRAS 56 0 0');

function correr(lineas) {
  const r = spawnSync(programa, { input: [...PERFIL, ...lineas].join('\n') + '\n', encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const toques = [], avisos = [], ruedas = [], apoyados = new Map(); let max = 0;
  for (const l of r.stdout.trim().split('\n')) {
    if (l.startsWith('#')) { avisos.push(l.slice(2)); continue; }
    const b = Buffer.from(l, 'hex');
    if (b[0] === 3) { assert.equal(b.length, 21); ruedas.push(b.readInt16BE(15)); continue; }
    assert.equal(b.length, 32); assert.equal(b[0], 2);
    const t = { a: ['v', '^', '~'][b[1]], id: Number(b.readBigUInt64BE(2)), x: b.readInt32BE(10), y: b.readInt32BE(14) };
    // La secuencia siempre tiene sentido.
    if (t.a === 'v') assert.ok(!apoyados.has(t.id), `apoyar repetido ${t.id}`); else assert.ok(apoyados.has(t.id), `${t.a} sin apoyar ${t.id}`);
    if (t.a === '^') apoyados.delete(t.id); else apoyados.set(t.id, t);
    max = Math.max(max, apoyados.size);
    assert.ok(max <= 10); assert.ok(t.x >= 0 && t.x <= 2400 && t.y >= 0 && t.y <= 2400);
    toques.push(t);
  }
  return { toques, avisos, ruedas, quedan: [...apoyados.keys()], texto: toques.map((t) => `${t.a}${t.id}@${t.x},${t.y}`).join(' ') };
}
const prueba = (nombre, fn) => { fn(); console.log('ok', nombre); };

const MIRA = [`K ${ALT} 1`, `K ${ALT} 0`];
const deLaMira = (r) => r.toques.filter((t) => t.id === 120 || t.id === 121);
prueba('sin activar no se toca nada', () => { assert.equal(correr([`K ${F} 1`, `K ${F} 0`]).toques.length, 0); });
prueba('una tecla toca su botón', () => { assert.equal(correr(['ACTIVO 1', `K ${F} 1`, `K ${F} 0`]).texto, 'v40@1536,626 ^40@1536,626'); });
prueba('la repetición de una tecla no vuelve a tocar', () => { assert.equal(correr(['ACTIVO 1', `K ${F} 1`, `K ${F} 1`, `K ${F} 0`, `K ${F} 0`]).toques.length, 2); });
prueba('la palanca espera un cuadro en el centro, sale y sigue la dirección', () => {
  const r = correr(['ACTIVO 1', `K ${W} 1`, 'D 15', 'NOCAPTURA', 'D 45', `K ${D} 1`, 'D 20', `K ${W} 0`, 'D 20', `K ${D} 0`, 'D 120']);
  const p = r.toques.filter((t) => t.id === 80);
  assert.equal(p.map((t) => t.a).join(''), 'v~~~~~^');
  assert.deepEqual([p[0].x, p[0].y], [360, 756]);
  assert.ok(p[1].y < 756 && p[2].y < p[1].y, 'sale en dos pasos'); assert.deepEqual([p[2].x, p[2].y], [360, 637]); // 11 % del alto
  assert.ok(p[3].x > 360 && p[3].y > 637);              // diagonal arriba-derecha
  assert.deepEqual([p[4].x, p[4].y], [479, 756]);       // derecha
  assert.deepEqual([p[5].x, p[5].y], [360, 756]);       // al soltar, al centro y luego se levanta
});
prueba('durante el primer cuadro el dedo no se mueve del centro', () => { assert.equal(correr(['ACTIVO 1', `K ${W} 1`, 'D 18', 'ACTIVO 0']).toques.map((t) => t.a).join(''), 'v^'); });
prueba('cambiar de dirección enseguida no vuelve a apoyar el dedo', () => {
  const p = correr(['ACTIVO 1', `K ${A} 1`, 'D 60', `K ${A} 0`, 'D 30', `K ${D} 1`, 'D 150', `K ${D} 0`, 'D 120']).toques.filter((t) => t.id === 80);
  assert.equal(p.map((t) => t.a).join(''), 'v~~~~~^'); assert.equal(p[4].x, 479);
});
prueba('alzar la mira de golpe: no pierde nada y casi no se apoya de nuevo', () => {
  const l = ['ACTIVO 1', ...MIRA]; for (let i = 0; i < 40; i++) l.push('R 0 -12', 'D 2'); l.push('D 140'); const m = deLaMira(correr(l));
  const g = m.reduce((n, t, i) => n + (t.a === '~' ? t.y - m[i - 1].y : 0), 0); assert.ok(Math.abs(g + 810) < 8, `480 cuentas son 810 px: ${g}`);
  assert.ok(m.filter((t) => t.a === 'v').length <= 3); for (let i = 1; i < m.length; i++) if (m[i].a === '~') assert.ok(m[i].y <= m[i - 1].y);
});
prueba('con W apoyada, la S manda; al soltarla vuelve la W', () => { const y = correr(['ACTIVO 1', `K ${W} 1`, 'D 40', `K ${S} 1`, 'D 10', `K ${S} 0`, 'D 10']).toques.filter((t) => t.id === 80).map((t) => t.y); assert.deepEqual(y.slice(-3), [875, 637, 637]); });
prueba('toques muy rápidos de dirección no se pisan', () => {
  const l = ['ACTIVO 1']; for (let i = 0; i < 15; i++) l.push(`K ${A} 1`, `D ${i % 3 ? 3 : 12}`, `K ${A} 0`, `D ${i % 2 ? 2 : 10}`);
  assert.equal(correr(l).quedan.length, 0);
});
/** Lo que gira la cámara: la suma de los arrastres, sin contar los saltos de un dedo al siguiente. */
const giro = (m) => m.reduce((n, t, i) => n + (t.a === '~' ? t.x - m[i - 1].x : 0), 0);
prueba('la mira sigue al mouse', () => {
  const l = ['ACTIVO 1', ...MIRA]; for (let i = 0; i < 20; i++) l.push('R 8 2', 'D 6'); l.push('D 20');
  const r = correr(l), m = deLaMira(r);
  assert.ok(r.avisos.includes('MIRA 1'));
  assert.equal(m[0].a, 'v'); assert.ok(m[0].x === 1536 && m[0].y === 432);
  assert.ok(Math.abs(giro(m) - 300) < 6, `160 cuentas son 300 px con 50 %: ${giro(m)}`);
  for (let i = 1; i < m.length; i++) assert.ok(m[i].x >= m[i - 1].x, 'nunca retrocede');
});
prueba('un mouse de 1000 avisos por segundo no satura: se suman sin perder nada', () => {
  const l = ['ACTIVO 1', ...MIRA]; for (let i = 0; i < 200; i++) l.push('R 1 0', 'D 1'); l.push('D 20');
  const m = deLaMira(correr(l)), n = m.filter((t) => t.a === '~').length;
  assert.ok(n > 15 && n <= 62, `envíos: ${n}`);
  assert.ok(Math.abs(giro(m) - 375) < 4, `giro ${giro(m)}`);
});
prueba('girar mucho a izquierda y derecha: vuelve al centro sin perder movimiento ni ir hacia atrás', () => {
  for (const s of [1, -1]) {
    const l = ['ACTIVO 1', ...MIRA]; for (let i = 0; i < 150; i++) l.push(`R ${s * 20} 0`, 'D 2'); l.push('D 160');
    const m = deLaMira(correr(l));
    assert.ok(Math.abs(giro(m) - s * 5625) < 12, `3000 cuentas son 5625 px: ${giro(m)}`);
    for (let i = 1; i < m.length; i++) if (m[i].a === '~') assert.ok((m[i].x - m[i - 1].x) * s >= 0, 'un arrastre nunca va hacia atrás');
    for (let i = 1; i < m.length; i++) if (m[i].a === 'v') assert.notEqual(m[i].id, m[i - 1].id, 'el dedo nuevo lleva otro número');
    const vueltas = m.filter((t) => t.a === '^').length; assert.ok(vueltas >= 2 && vueltas <= 9, `vueltas ${vueltas}`);
  }
});
prueba('con el mouse quieto un rato, el dedo se levanta; al moverlo, vuelve a apoyarse y sigue', () => {
  const m = deLaMira(correr(['ACTIVO 1', ...MIRA, 'R 100 0', 'D 600', 'NOCAPTURA', 'R 40 0', 'D 20'])); assert.equal(m.map((t) => t.a).join(''), 'v~^v~^');
  assert.equal(m[3].x, 1536); assert.equal(giro(m), 263, '140 cuentas'); assert.equal(deLaMira(correr(['ACTIVO 1', ...MIRA, 'R 20 0', 'D 260'])).filter((t) => t.a === 'v').length, 1);
});
prueba('en el borde se levanta y se apoya sin espera: ni un hueco', () => {
  const m = deLaMira(correr(['ACTIVO 1', ...MIRA, 'R 900 0'])); assert.equal(m.map((t) => t.a).join(''), 'v~^v~^v~^'.slice(0, m.length)); assert.ok(Math.abs(giro(m) - 1688) < 4, String(giro(m)));
});
prueba('el cursor es un dedo: toca donde está, arrastra y se ve en la app', () => {
  const r = correr(['ACTIVO 1', 'R 128 0', 'D 10', `K ${CLIC} 1`, 'D 10', 'R 64 32', 'D 10', `K ${CLIC} 0`]);
  assert.equal(r.texto, 'v1@1440,540 ~1@1560,600 ^1@1560,600');
  assert.ok(r.avisos.includes('PUNTERO 5000 5000 1') && r.avisos.includes('PUNTERO 6000 5000 2') && r.avisos.includes('PUNTERO 6500 5556 1'), r.avisos.join('|'));
});
prueba('el clic cae donde se ve el cursor aunque se acabe de mover', () => { assert.equal(correr(['ACTIVO 1', 'R 10 0', 'R 10 0', 'R 108 0', `K ${CLIC} 1`, `K ${CLIC} 0`]).texto, 'v1@1440,540 ^1@1440,540'); });
prueba('el cursor no sale de la pantalla y respeta su velocidad', () => {
  const r = correr(['ACTIVO 1', 'R 9000 9000', 'D 10', `K ${CLIC} 1`, `K ${CLIC} 0`]); assert.equal(r.texto, 'v1@2399,1079 ^1@2399,1079');
  assert.equal(correr(['VELOCIDAD 100', 'ACTIVO 1', 'R 64 0', `K ${CLIC} 1`]).texto.split(' ')[0], 'v1@1440,540');
});
prueba('pasar del cursor a la mira con el clic pulsado no deja el dedo apoyado', () => {
  const r = correr(['ACTIVO 1', `K ${CLIC} 1`, ...MIRA, `K ${CLIC} 0`, ...MIRA, `K ${CLIC} 1`, `K ${CLIC} 0`]);
  assert.equal(r.toques.filter((t) => t.id === 1).map((t) => t.a).join(''), 'v^v^');
  assert.equal(correr(['ACTIVO 1', `K ${CLIC} 1`, 'ACTIVO 0']).quedan.length, 0);
});
prueba('alternar muy rápido durante la vuelta al centro no rompe nada', () => {
  const l = ['ACTIVO 1']; for (let i = 0; i < 30; i++) l.push(...MIRA, 'R 900 0', `D ${i % 7}`); assert.ok(correr(l).quedan.length <= 1);
});
prueba('teclas maestras: las del mapeo valen en pausa y ninguna llega al juego', () => {
  const r = correr(['MAESTRAS 56 68 67', `T 0 0 0`, 'K 68 1', 'K 68 0', 'K 67 1', 'K 67 0', 'ACTIVO 1', 'K 68 1', 'K 68 0']);
  assert.deepEqual(r.avisos.filter((a) => a.startsWith('PEDIDO')), ['PEDIDO MAPEO', 'PEDIDO VER', 'PEDIDO MAPEO']); assert.equal(r.toques.length, 0);
  const q = correr([`MAESTRAS ${CLIC + 3} 0 0`, 'ACTIVO 1', `K ${CLIC + 3} 1`, `K ${CLIC + 3} 0`]); assert.ok(q.avisos.includes('MIRA 1'), 'un botón del mouse también sirve');
});
prueba('la maestra: un toque cambia; mantenida, vuelve al soltar', () => {
  const m = (l) => correr(['ACTIVO 1', ...l]).avisos.filter((x) => x.startsWith('MIRA')).join(' ');
  assert.equal(m([`K ${ALT} 1`, 'D 100', `K ${ALT} 0`, 'D 5']), 'MIRA 1 MIRA 0'); // el último es el cierre
  assert.equal(m([...MIRA, `K ${ALT} 1`, 'D 400', `K ${ALT} 0`, 'D 5']), 'MIRA 1 MIRA 0 MIRA 1 MIRA 0');
});
prueba('sin mira en el perfil, la maestra apaga el cursor y el clic pasa a ser tecla', () => {
  const r = correr(['PERFIL 1', `T 0.25 0.5 ${CLIC}`, 'ACTIVO 1', ...MIRA, 'R 50 0', `K ${CLIC} 1`, `K ${CLIC} 0`]); assert.equal(r.texto, 'v40@600,540 ^40@600,540');
});
prueba('los botones del mouse y la rueda, con la mira, son teclas', () => {
  const r = correr(['ACTIVO 1', ...MIRA, `K ${CLIC} 1`, `K ${CLIC} 0`, 'W 1', 'D 80']);
  assert.ok(r.texto.includes('v240@2016,713 ^240@2016,713'), r.texto);
  assert.ok(r.texto.includes('v280@1464,972') && r.texto.includes('^280@1464,972'), 'la rueda da un pulso');
});
prueba('con el cursor, la rueda desplaza', () => { const r = correr(['ACTIVO 1', 'W 1', 'W -1']); assert.deepEqual(r.ruedas, [2048, -2048]); });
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
prueba('al esperar una tecla vale Esc y no el clic izquierdo', () => { const r = correr(['CAPTURA', `K ${CLIC} 1`, `K ${CLIC} 0`, 'K 1 1', 'K 1 0']); assert.deepEqual(r.avisos.filter((x) => x.startsWith('TECLA')), ['TECLA 1']); });
prueba('más de diez dedos a la vez no rompen nada', () => {
  const l = ['PERFIL 14']; for (let i = 0; i < 14; i++) l.push(`T 0.${10 + i} 0.5 ${2 + i}`); l.push('ACTIVO 1');
  for (let i = 0; i < 14; i++) l.push(`K ${2 + i} 1`); for (let i = 0; i < 14; i++) l.push(`K ${2 + i} 0`);
  const r = correr(l); assert.equal(r.quedan.length, 0); assert.equal(r.toques.filter((t) => t.a === 'v').length, 10);
});
prueba('órdenes mal formadas se ignoran', () => { assert.equal(correr(['PERFIL 3', 'T x y z', 'basura', `T 0.5 0.5 ${F}`, 'ACTIVO 1', 'PANTALLA -5 0', 'CURSOR', `K ${F} 1`, `K ${F} 0`, 'K 99999 1']).toques.length, 2); });
