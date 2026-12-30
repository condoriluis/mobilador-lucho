// Genera en dist/ los dos instaladores de Windows. Funciona en Windows y en Linux, sin Wine.
//   Mobilador-USB-Completo-<versión>.exe      lleva todo dentro; no necesita internet.
//   Mobilador-USB-Instalador-<versión>.exe    liviano: descarga el completo al abrirlo y comprueba su huella.
// electron-builder prepara la carpeta de la app y NSIS (makensis) empaqueta con los guiones de build/.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import path from 'node:path';
import { firmar, hayCertificado } from './firmar.mjs';
import { prepararComplementos } from './complementos-nsis.mjs';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(path.join(raiz, 'package.json'), 'utf8'));
// De aquí descarga el instalador liviano: la versión publicada en GitHub con este mismo número.
const DESCARGAS = process.env.MOBILADOR_DESCARGAS || `https://github.com/condoriluis/mobilador-lucho/releases/download/v${version}`;
const correr = (programa, args, opciones = {}) => execFileSync(programa, args, { cwd: raiz, stdio: 'inherit', ...opciones });

correr(process.execPath, ['scripts/descargar-scrcpy.mjs']);
correr(process.execPath, ['scripts/compilar-motor.mjs']);
correr(process.execPath, ['scripts/compilar-receptor.mjs']);
// koffi trae su parte nativa en un paquete por sistema. Al empaquetar desde otro sistema hay que pedir el de Windows.
if (process.platform !== 'win32') correr('npm', ['install', '--no-save', '--os=win32', '--cpu=x64', '--no-audit', '--no-fund', 'koffi']);
if (!existsSync(path.join(raiz, 'node_modules', '@koromix', 'koffi-win32-x64'))) throw new Error('Falta la parte de Windows de koffi (@koromix/koffi-win32-x64).');
rmSync(path.join(raiz, 'dist'), { recursive: true, force: true });
correr(process.execPath, [path.join(raiz, 'node_modules', 'electron-builder', 'cli.js'), '--win', '--x64', '--dir']);

// Primero se firma el programa, para que vaya firmado dentro del instalador; después, cada instalador.
firmar([path.join(raiz, 'dist', 'win-unpacked', 'Mobilador-USB.exe'), path.join(raiz, 'dist', 'win-unpacked', 'resources', 'motor', 'motor.exe'), path.join(raiz, 'dist', 'win-unpacked', 'resources', 'motor', 'lector.dll')]);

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
function empaquetar(guion, salida, datos) {
  const definir = Object.entries({ VERSION: version, SALIDA: salida, ICONO: path.join(raiz, 'build', 'icon.ico'), ...datos }).map(([k, v]) => `-D${k}=${v}`);
  correr(programa, ['-V2', '-INPUTCHARSET', 'UTF8', ...definir, path.join(raiz, 'build', guion)], { env });
  firmar([salida]);
}

const completo = path.join(raiz, 'dist', `Mobilador-USB-Completo-${version}.exe`);
empaquetar('instalador.nsi', completo, { ORIGEN: path.join(raiz, 'dist', 'win-unpacked') });

// El liviano lleva anotadas la dirección, el tamaño y la huella del completo ya firmado.
const liviano = path.join(raiz, 'dist', `Mobilador-USB-Instalador-${version}.exe`);
empaquetar('instalador-web.nsi', liviano, {
  COMPLEMENTOS: prepararComplementos(),
  URL: `${DESCARGAS}/${path.basename(completo)}`,
  HUELLA: createHash('sha256').update(readFileSync(completo)).digest('hex'),
  TAMANO: Math.round(statSync(completo).size / 1e6),
});

const firma = hayCertificado() ? 'firmados' : 'sin firmar: falta WIN_CSC_LINK';
console.log(`Instaladores listos (${firma}):\n  ${liviano} (${Math.round(statSync(liviano).size / 1024)} KB)\n  ${completo} (${Math.round(statSync(completo).size / 1e6)} MB)`);
