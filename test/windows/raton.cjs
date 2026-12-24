'use strict';
// Prueba en un Windows de verdad: se mueve el mouse con la función de Windows y se mide lo que entrega raton.js.
//   npx electron test/windows/raton.cjs
const { app, utilityProcess } = require('electron');
const path = require('node:path');
const { spawn } = require('node:child_process');
const nativa = require('../../electron/ventana-nativa');

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let mal = 0;
const ver = (que, bien, dato = '') => { if (!bien) mal++; console.log(bien ? 'ok   ' : 'FALLA', que, dato); };

/** Mueve el mouse `veces` veces, una cada milisegundo, desde otro proceso. */
const mover = (dx, dy, veces) => new Promise((ok) => {
  const codigo = `const k=require(${JSON.stringify(require.resolve('koffi'))});const f=k.load('user32.dll').func('void mouse_event(uint32_t q,int32_t x,int32_t y,uint32_t d,uintptr_t e)');
    let n=0,t=performance.now();while(n<${veces}){if(performance.now()-t>=n){f(1,${dx},${dy},0,0);n++;}}`;
  spawn(process.execPath, ['-e', codigo], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'inherit' }).on('exit', ok);
});

app.whenReady().then(async () => {
  // Una ventana emergente simple, sin marco, como la que abre scrcpy: así lo que se mide es lo que hará con el juego.
  const user32 = require('koffi').load('user32.dll');
  const crear = user32.func('intptr_t CreateWindowExW(uint32_t ex, const char16_t *clase, const char16_t *titulo, uint32_t estilo, int x, int y, int w, int h, intptr_t padre, intptr_t menu, intptr_t modulo, void *dato)');
  const rectangulo = user32.func('bool GetWindowRect(intptr_t ventana, void *destino)');
  const mia = crear(0, 'STATIC', 'Prueba de ventana', 0x90000000, 100, 100, 600, 300, 0, 0, 0, null); await esperar(300);
  // Ventanas: encontrar, mover y ordenar.
  const h = nativa.buscar('Prueba de ventana');
  ver('ventana: se encuentra', !!h, String(h));
  ver('ventana: se mueve', nativa.colocar(h, { x: 40, y: 50, width: 500, height: 280 })); await esperar(200);
  const r = Buffer.alloc(16); rectangulo(mia, r); const b = [0, 4, 8, 12].map((n) => r.readInt32LE(n)); ver('ventana: queda donde se pidió', b.join() === '40,50,540,330', b.join());
  ver('ventana: subir, encima y bajar', nativa.subir(h) && nativa.encima(h) && nativa.bajar(h));

  // Mouse: suma exacta, ritmo constante y apagado.
  const p = utilityProcess.fork(path.join(__dirname, '..', '..', 'electron', 'raton.js'));
  let listo = null, avisos = [];
  p.on('message', (m) => { if ('listo' in m) listo = m.listo; else avisos.push({ ...m, t: performance.now() }); });
  await esperar(1200); p.postMessage({ activo: true }); await esperar(400);
  ver('mouse: Windows acepta la lectura directa', listo === true);
  for (const [nombre, dx, dy, n] of [['derecha', 3, 0, 1000], ['izquierda', -3, 0, 1000], ['arriba', 0, -2, 600]]) {
    avisos = []; await mover(dx, dy, n); await esperar(150);
    const x = avisos.reduce((s, a) => s + a.dx, 0), y = avisos.reduce((s, a) => s + a.dy, 0);
    const huecos = avisos.slice(1).map((a, i) => a.t - avisos[i].t).sort((a, c) => a - c), q = (f) => huecos[Math.floor(huecos.length * f)]?.toFixed(1);
    ver(`mouse ${nombre}: no se pierde nada`, x === dx * n && y === dy * n, `${x},${y} de ${dx * n},${dy * n}`);
    ver(`mouse ${nombre}: ritmo constante`, avisos.length > n / 14 && Number(q(0.5)) <= 10 && Number(q(0.95)) <= 20, `${avisos.length} avisos en ${n} ms; entre avisos: mitad ${q(0.5)} ms, 95 % ${q(0.95)} ms, máximo ${q(0.999)} ms`);
  }
  p.postMessage({ activo: false }); await esperar(100); avisos = []; await mover(5, 0, 50); await esperar(100);
  ver('mouse: apagado, no entrega nada', avisos.length === 0, String(avisos.length));
  p.kill(); app.exit(mal ? 1 : 0);
}).catch((e) => { console.error('FALLO', e); app.exit(1); });
setTimeout(() => { console.error('FALLO: demasiado tiempo'); app.exit(1); }, 60000);
