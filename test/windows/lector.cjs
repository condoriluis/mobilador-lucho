'use strict';
// Prueba en un Windows de verdad del camino entero de la cámara: una ventana de Electron delante y con el mouse capturado,
// como en la partida; el lector dentro de este programa y el motor aparte. Se mueve un mouse de 1000 Hz y se mide lo que sale.
//   npm run motor && npx electron test/windows/lector.cjs
const { app, BrowserWindow } = require('electron');
const path = require('node:path'), net = require('node:net'), fs = require('node:fs');
const { spawn } = require('node:child_process');
const { abrirMotor, lineasDePerfil } = require('../../electron/motor');
const lector = require('../../electron/lector');
const RAIZ = path.join(__dirname, '..', '..'), CARPETA = path.join(RAIZ, 'vendor', 'motor');
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let mal = 0;
const ver = (que, bien, dato = '') => { if (!bien) mal++; console.log(bien ? 'ok   ' : 'FALLA', que, dato); };
setTimeout(() => { console.error('FALLO: demasiado tiempo'); app.exit(1); }, 75000);

const otro = (codigo) => new Promise((ok) => spawn(process.execPath, ['-e', `const u=require(${JSON.stringify(require.resolve('koffi'))}).load('user32.dll');const f=u.func('void mouse_event(uint32_t q,int32_t x,int32_t y,uint32_t d,uintptr_t e)');const k=u.func('void keybd_event(uint8_t v,uint8_t s,uint32_t q,uintptr_t e)');const esp=(ms)=>{const t=performance.now();while(performance.now()-t<ms);};${codigo}`], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'inherit' }).on('exit', ok));
const mover = (n) => otro(`let n=0,t=performance.now();while(n<${n})if(performance.now()-t>=n){f(1,n%600<300?3:-3,0,0,0);n++;}`);

app.whenReady().then(async () => {
  let b = Buffer.alloc(0), medidas = null;
  const servidor = net.createServer((s) => { s.write(Buffer.from([0])); s.on('data', (d) => { b = Buffer.concat([b, d]); }); s.on('error', () => {}); });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const toques = () => { const r = []; for (let i = 0; i + 32 <= b.length; i += 32) r.push({ a: b[i + 1], id: Number(b.readBigUInt64BE(i + 2)), x: b.readInt32BE(i + 10) }); return r; };
  const medir = async () => { medidas = null; motor.decir('medidas'); for (let i = 0; i < 40 && !medidas; i++) await esperar(20); return medidas; };
  const abrir = () => abrirMotor(path.join(CARPETA, 'motor.exe'), servidor.address().port, (que, dato) => { if (que === 'medidas') medidas = dato; });

  const pagina = path.join(app.getPath('temp'), 'mobilador-lector.html'); fs.writeFileSync(pagina, '<body style="background:#123">');
  const w = new BrowserWindow({ width: 700, height: 420, frame: false, transparent: true, alwaysOnTop: true });
  await w.loadFile(pagina);
  await otro('k(0x12,0,0,0);k(0x12,0,2,0);'); // Windows solo deja pasar delante a quien acaba de recibir una tecla
  w.show(); w.moveTop(); w.focus(); await esperar(400);
  const asa = w.getNativeWindowHandle().readBigUInt64LE();
  ver('la ventana está delante', w.isFocused() && require('../../electron/ventana-nativa').estaDelante(asa));
  await w.webContents.executeJavaScript('new Promise(r=>{document.onpointerlockchange=()=>r(1);const p=document.body.requestPointerLock();if(p&&p.catch)p.catch(()=>r(0));setTimeout(()=>r(0),3000)})', true).then((si) => ver('el mouse queda capturado', si === 1));

  let motor = null;
  const empezar = async (directo, envio) => {
    motor = await abrir(); b = Buffer.alloc(0);
    const t = (tecla, x) => ({ tipo: 'toque', tecla, x, y: 30 });
    motor.decir(...lineasDePerfil({ tamano: { ancho: 2400, alto: 1080 }, envio, atajos: ['F1'], perfil: { cursor: 'AltLeft', teclas: [{ tipo: 'mira', x: 50, y: 50, sx: 50, sy: 50 }, t('KeyW', 10), t('Mouse3', 20), t('Mouse4', 30), t('Mouse0', 40)] } }), `ventana ${asa}`);
    const acepta = lector.atender(CARPETA, directo ? motor.buzon : 0);
    motor.decir(`lector ${directo ? 1 : 0}`, 'juego 1', 'mira 1'); await esperar(250);
    return acepta;
  };
  const acabar = async () => { lector.atender(CARPETA, 0); motor.cerrar(); await esperar(900); };

  // Cómo era hasta la 0.4.1: el motor lee desde su propio programa. Solo para comparar.
  await empezar(false, '125'); await mover(1500); await esperar(120); let m = await medir();
  console.log(`nota  antes, desde el motor: ${m.avisos} avisos de 1500; envíos cada ${m.ritmo50} ms, 95 % ${m.ritmo95} ms`); await acabar();

  for (const envio of ['125', '250', '500']) {
    const paso = 1000 / envio;
    ver(`${envio} Hz: Windows acepta el lector`, await empezar(true, envio));
    await mover(1500); await esperar(120); m = await medir();
    ver(`${envio} Hz: llega todo el movimiento`, m.cuentas === 4500 && m.avisos >= 1350, `${m.avisos} avisos de 1500, recorrido ${m.cuentas} de 4500`);
    ver(`${envio} Hz: envíos a ritmo parejo`, m.ritmo50 <= paso * 1.2 + 0.2 && m.ritmo95 <= paso * 1.5 + 0.5, `cada ${m.ritmo50} ms, 95 % ${m.ritmo95} ms; del aviso al envío, 99 % ${m.envio99} ms`);
    if (envio === '125') {
      b = Buffer.alloc(0);
      await otro('k(0x57,0x11,0,0);esp(60);k(0x57,0x11,2,0);esp(60);f(0x80,0,0,1,0);esp(60);f(0x100,0,0,1,0);esp(60);f(0x80,0,0,2,0);esp(60);f(0x100,0,0,2,0);esp(60);f(2,0,0,0,0);esp(60);f(4,0,0,0,0);'); await esperar(120);
      const orden = toques().filter((q) => q.id >= 80).map((q) => `${q.id}:${q.a}`).join(' ');
      ver('W, los dos laterales y el clic tocan su control', orden === '80:0 80:1 120:0 120:1 160:0 160:1 200:0 200:1', orden);
      // Con la interfaz parada a propósito, la cámara sigue: el lector tiene su propio hilo.
      const antes = (await medir()).avisos, moviendo = mover(1000); await esperar(450); const t0 = Date.now(); while (Date.now() - t0 < 300); await moviendo; await esperar(120); m = await medir();
      ver('la interfaz parada 300 ms no frena la cámara', m.avisos - antes >= 900 && m.ritmo95 <= paso * 1.5 + 0.5, `${m.avisos - antes} avisos de 1000; 95 % ${m.ritmo95} ms`);
    }
    await acabar();
  }
  await empezar(true, '125'); lector.atender(CARPETA, 0); motor.decir('juego 0'); await esperar(60); b = Buffer.alloc(0); await mover(60); await esperar(80);
  ver('sin jugar no se escucha nada', b.length === 0, String(b.length)); await acabar();

  // Minimizar la ventana del video y notar que hay otro programa delante: de eso depende que las teclas dibujadas se quiten.
  const nativa = require('../../electron/ventana-nativa'), otra = (title) => { const v = new BrowserWindow({ width: 500, height: 300, title }); return v; };
  const v = otra('Video de prueba'), programa = otra('Otro programa'), video = nativa.buscar('Video de prueba'), capa = w.getNativeWindowHandle();
  const delante = async (x) => { await otro('k(0x12,0,0,0);k(0x12,0,2,0);'); x.moveTop(); x.focus(); nativa.activar(x.getNativeWindowHandle()); await esperar(400); };
  ver('encuentra la ventana del video', !!video);
  await delante(w); ver('con la capa delante no está fuera', !nativa.estaFuera(capa, video));
  await delante(v); ver('con el video delante no está fuera', !nativa.estaFuera(capa, video) && nativa.estaDelante(video));
  await delante(programa); ver('con otro programa delante sí está fuera', nativa.estaFuera(capa, video));
  nativa.minimizar(video); await esperar(500); ver('el video se minimiza', nativa.minimizada(video) && v.isMinimized());
  nativa.colocar(video, { x: 50, y: 50, width: 400, height: 300 }); await esperar(300); ver('recolocarlo no lo saca de la barra', nativa.minimizada(video));
  nativa.subir(video); await esperar(500); ver('y vuelve', !nativa.minimizada(video));
  app.exit(mal ? 1 : 0);
}).catch((e) => { console.error('FALLO', e); app.exit(1); });
