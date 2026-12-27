'use strict';
// Puente con el motor nativo (carpeta motor/): lo arranca, le pasa el perfil y recibe sus avisos.
// Si no está o no arranca, `abrirMotor` devuelve null y los toques salen por el camino de siempre (control.js).
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const TIPOS = ['toque', 'libre', 'repetido', 'macro', 'palanca', 'deslizar', 'zoom', 'mira'];
const GIROS = ['pausa', 'dedos', 'seguido', 'continuo'];
const DEDOS_POR_BOTON = 40; // igual que en web/juego.js

/** Las órdenes que describen un perfil. `d` trae perfil, tamano, giro, envio y las teclas que son atajos. */
function lineasDePerfil(d) {
  const { ancho, alto } = d.tamano, n = (v) => Number(v ?? 0) || 0, t = (v) => (/^[A-Za-z0-9]{1,24}$/.test(v || '') ? v : '-');
  // Con el celular en vertical no hay juego que controlar.
  const teclas = alto > ancho ? [] : d.perfil.teclas, mira = teclas.some((k) => k.tipo === 'mira');
  const l = [`pantalla ${ancho} ${alto}`, `reservadas ${[...d.atajos, ...(mira ? [d.perfil.cursor] : [])].map(t).filter((x) => x !== '-').join(' ')}`,
    `perfil ${ancho / alto} 0 ${Math.max(0, GIROS.indexOf(d.giro))} ${n(d.envio) || 125}`];
  teclas.forEach((k, i) => l.push(['c', TIPOS.indexOf(k.tipo), (i + 1) * DEDOS_POR_BOTON, n(k.x), n(k.y), n(k.radio), n(k.sx), n(k.sy), n(k.veces) || 8, n(k.pausa) || 80,
    +!!k.invertir, +!!k.arrastre, +!!k.repetir, +(k.modo === 'secuencia'), ...['tecla', 'arriba', 'abajo', 'izquierda', 'derecha', 'acercar', 'alejar'].map((c) => t(k[c])),
    ...(k.puntos || []).flatMap((p) => [n(p.x), n(p.y)])].join(' ')));
  return [...l, 'fin'];
}

/** Dónde está el motor: instalado, junto a scrcpy; en desarrollo, en vendor/motor o donde diga MOBILADOR_MOTOR. */
function rutaMotor(app) {
  if (process.env.MOBILADOR_MOTOR && !app.isPackaged) return process.env.MOBILADOR_MOTOR;
  if (process.platform !== 'win32') return '';
  return app.isPackaged ? path.join(process.resourcesPath, 'motor', 'motor.exe') : path.join(__dirname, '..', 'vendor', 'motor', 'motor.exe');
}

/** Arranca el motor contra el puerto que lleva al celular. Resuelve cuando ya está conectado, o con null si no pudo. */
function abrirMotor(ruta, puerto, alAvisar = () => {}) {
  return new Promise((ok) => {
    if (!ruta || !fs.existsSync(ruta)) return ok(null);
    let vivo = true, resto = '', hecho = false;
    const p = spawn(ruta, [String(puerto)], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const decir = (...lineas) => { if (vivo) p.stdin.write(lineas.join('\n') + '\n'); };
    const fin = () => { if (!vivo) return; vivo = false; clearTimeout(reloj); if (hecho) alAvisar('cerrado'); else { hecho = true; ok(null); } };
    const reloj = setTimeout(() => { if (!hecho) { p.kill(); fin(); } }, 4000);
    p.stdin.on('error', () => {}); p.on('error', fin); p.on('exit', fin);
    p.stdout.on('data', (d) => {
      const l = (resto + d).split(/\r?\n/); resto = l.pop();
      for (const linea of l) {
        if (linea === 'listo' && !hecho) { hecho = true; clearTimeout(reloj); ok({ decir, cerrar: () => { decir('salir'); vivo = false; setTimeout(() => p.kill(), 800); } }); }
        else if (linea.startsWith('medidas ')) { try { alAvisar('medidas', JSON.parse(linea.slice(8))); } catch { /* línea cortada */ } }
        else alAvisar(linea);
      }
    });
  });
}

module.exports = { abrirMotor, lineasDePerfil, rutaMotor };
