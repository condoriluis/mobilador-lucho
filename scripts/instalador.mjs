// Genera dist/luchodev-Instalador-<versión>.exe. Funciona en Windows y en Linux, sin Wine:
// electron-builder prepara la carpeta de la app y NSIS (makensis) la empaqueta con build/instalador.nsi.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import path from 'node:path';
import { firmar, hayCertificado } from './firmar.mjs';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(path.join(raiz, 'package.json'), 'utf8'));
const correr = (programa, args, opciones = {}) => execFileSync(programa, args, { cwd: raiz, stdio: 'inherit', ...opciones });

correr(process.execPath, ['scripts/descargar-scrcpy.mjs']);
rmSync(path.join(raiz, 'dist'), { recursive: true, force: true });
correr(process.execPath, [path.join(raiz, 'node_modules', 'electron-builder', 'cli.js'), '--win', '--x64', '--dir']);

// Primero se firma el programa, para que vaya firmado dentro del instalador; al final, el instalador.
firmar([path.join(raiz, 'dist', 'win-unpacked', 'luchodev.exe')]);

/** makensis del sistema o, si no hay, el que electron-builder guarda en su caché. */
function buscarNsis() {
  const cache = path.join(process.env.ELECTRON_BUILDER_CACHE || path.join(homedir(), process.platform === 'win32' ? 'AppData/Local/electron-builder/Cache' : '.cache/electron-builder'), 'nsis-3.0.4.1');
  for (const carpeta of existsSync(cache) ? readdirSync(cache) : []) {
    const base = path.join(cache, carpeta);
    const programa = process.platform === 'win32' ? path.join(base, 'Bin', 'makensis.exe') : path.join(base, process.platform === 'darwin' ? 'mac' : 'linux', 'makensis');
    if (existsSync(programa)) return { programa, env: { ...process.env, NSISDIR: base } };
  }
  return { programa: 'makensis', env: process.env };
}
const { programa, env } = buscarNsis();
const salida = path.join(raiz, 'dist', `luchodev-Instalador-${version}.exe`);
const definir = (nombre, valor) => `-D${nombre}=${valor}`;
correr(programa, ['-V2', '-INPUTCHARSET', 'UTF8', definir('VERSION', version), definir('SALIDA', salida), definir('ICONO', path.join(raiz, 'build', 'icon.ico')),
  definir('ORIGEN', path.join(raiz, 'dist', 'win-unpacked')), path.join(raiz, 'build', 'instalador.nsi')], { env });
firmar([salida]);
console.log(`Instalador listo${hayCertificado() ? ' y firmado' : ' (sin firmar: falta WIN_CSC_LINK)'}: ${salida}`);
