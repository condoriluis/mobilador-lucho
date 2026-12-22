// Deja en vendor/nsis el complemento INetC de NSIS, que el instalador liviano usa para descargar por HTTPS.
// Sale del paquete de recursos de NSIS que publica electron-builder; se comprueba su huella antes de usarlo.
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import path from 'node:path';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { nsis } = JSON.parse(readFileSync(path.join(raiz, 'package.json'), 'utf8')).complementos;
export const carpetaComplementos = path.join(raiz, 'vendor', 'nsis');
const dll = path.join(carpetaComplementos, 'INetC.dll');

function sieteZip() {
  for (const p of ['7z', '7za', '7zr']) if (spawnSync(p, ['i'], { stdio: 'ignore' }).status === 0) return p;
  const cache = path.join(homedir(), '.cache', 'electron-builder', '7zip@1.0.0');
  for (const c of existsSync(cache) ? readdirSync(cache) : []) { const p = path.join(cache, c, 'bin', '7za'); if (existsSync(p)) return p; }
  throw new Error('Hace falta 7-Zip (7z) para extraer los complementos de NSIS.');
}

export function prepararComplementos() {
  if (existsSync(dll)) return carpetaComplementos;
  mkdirSync(carpetaComplementos, { recursive: true });
  const nombre = `nsis-resources-${nsis.version}`;
  const archivo = path.join(carpetaComplementos, `${nombre}.7z`);
  execFileSync('curl', ['-fsSL', '-o', archivo, `https://github.com/electron-userland/electron-builder-binaries/releases/download/${nombre}/${nombre}.7z`], { stdio: 'inherit' });
  const huella = createHash('sha256').update(readFileSync(archivo)).digest('hex');
  if (huella !== nsis.sha256) { rmSync(archivo); throw new Error(`La huella de los complementos de NSIS no coincide: ${huella}`); }
  execFileSync(sieteZip(), ['e', '-y', `-o${carpetaComplementos}`, archivo, 'plugins/x86-unicode/INetC.dll'], { stdio: 'ignore' });
  rmSync(archivo);
  if (!existsSync(dll)) throw new Error('No se encontró INetC.dll en los complementos de NSIS.');
  return carpetaComplementos;
}
