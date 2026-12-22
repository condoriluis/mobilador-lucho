// Descarga scrcpy oficial para Windows, comprueba su huella y lo deja en vendor/scrcpy.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { scrcpy } = JSON.parse(readFileSync(path.join(raiz, 'package.json'), 'utf8'));
const destino = path.join(raiz, 'vendor', 'scrcpy');
const marca = path.join(destino, '.version');
if (existsSync(marca) && readFileSync(marca, 'utf8') === scrcpy.version) { console.log(`scrcpy ${scrcpy.version} ya está`); process.exit(0); }

const nombre = `scrcpy-win64-v${scrcpy.version}`;
const url = `https://github.com/Genymobile/scrcpy/releases/download/v${scrcpy.version}/${nombre}.zip`;
const zip = path.join(raiz, 'vendor', `${nombre}.zip`);
mkdirSync(path.join(raiz, 'vendor'), { recursive: true });
execFileSync('curl', ['-fsSL', '-o', zip, url], { stdio: 'inherit' });
const huella = createHash('sha256').update(readFileSync(zip)).digest('hex');
if (huella !== scrcpy.sha256) { rmSync(zip); throw new Error(`La huella de scrcpy no coincide: ${huella}`); }
rmSync(destino, { recursive: true, force: true });
execFileSync(process.platform === 'win32' ? 'tar' : 'unzip', process.platform === 'win32' ? ['-xf', zip, '-C', path.join(raiz, 'vendor')] : ['-q', '-o', zip, '-d', path.join(raiz, 'vendor')]);
renameSync(path.join(raiz, 'vendor', nombre), destino);
rmSync(zip);
writeFileSync(marca, scrcpy.version);
console.log(`scrcpy ${scrcpy.version} listo en vendor/scrcpy`);
