'use strict';
// Compara las formas de leer el mouse (ver ritmo.c) con uno de 1000 Hz. Solo informa: no aprueba ni suspende nada.
const { spawn, execFileSync } = require('node:child_process'), path = require('node:path'), os = require('node:os');
const EXE = path.join(os.tmpdir(), 'ritmo.exe');
execFileSync('gcc', ['-O2', '-static', path.join(__dirname, 'ritmo.c'), '-o', EXE], { stdio: 'inherit' });
const mover = (n) => new Promise((ok) => spawn(process.execPath, ['-e', `const f=require(${JSON.stringify(require.resolve('koffi'))}).load('user32.dll').func('void mouse_event(uint32_t q,int32_t x,int32_t y,uint32_t d,uintptr_t e)');let n=0,t=performance.now();while(n<${n})if(performance.now()-t>=n){f(1,3,0,0,0);n++;}`], { stdio: 'inherit' }).on('exit', ok));
/** Lanza una forma y resuelve cuando escribe lo que se espera. */
const abrir = (args, espera) => new Promise((ok) => { let s = ''; const p = spawn(EXE, args); p.stdout.on('data', (d) => { s += d; const m = espera.exec(s); if (m) ok({ p, m, s: () => s }); }); p.on('exit', () => ok({ p, m: null, s: () => s })); });
setTimeout(() => { console.error('nota  ritmo: demasiado tiempo'); process.exit(0); }, 90000).unref();
(async () => {
  for (const forma of ['fondo', 'hija', 'colas', 'hilo', 'propia']) for (let vez = 0; vez < 2; vez++) {
    const ajena = ['hilo', 'propia'].includes(forma) ? null : await abrir(['delante'], /ventana (\d+) delante=(\d)/);
    const r = await abrir([forma, ...(ajena && ajena.m ? [ajena.m[1]] : [])], /listo/);
    const fin = new Promise((ok) => (r.p.exitCode === null ? r.p.on('exit', ok) : ok()));
    await mover(1500); await fin;
    console.log('nota  ritmo, 1500 avisos a 1000 Hz:', r.s().replace(/\s+/g, ' ').trim(), ajena ? `(otra ventana delante=${ajena.m?.[2]})` : '');
    ajena?.p.kill();
  }
  process.exit(0);
})();
