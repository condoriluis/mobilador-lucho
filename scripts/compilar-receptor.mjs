// Compila el receptor de toques del celular (carpeta receptor/) en vendor/receptor/receptor.jar. Basta con Java: el paso a
// formato de Android lo hace dx, de Google, que se descarga una vez y se comprueba por su huella.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), receptor = path.join(raiz, 'receptor'), vendor = path.join(raiz, 'vendor');
const DX = 'dalvik-dx-16.0.1.jar', HUELLA = '1e4b645628e3bdb097b5331d669e177ef235a551582a8c646dbe36865e541907', dx = path.join(vendor, DX);
const huella = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
mkdirSync(path.join(vendor, 'receptor'), { recursive: true });
if (!existsSync(dx) || huella(dx) !== HUELLA) {
  execFileSync('curl', ['-fsSL', '--retry', '4', '-o', `${dx}.parte`, `https://repo1.maven.org/maven2/com/jakewharton/android/repackaged/dalvik-dx/16.0.1/${DX}`], { stdio: 'inherit' });
  if (huella(`${dx}.parte`) !== HUELLA) { rmSync(`${dx}.parte`); throw new Error('La huella de dx no coincide.'); }
  renameSync(`${dx}.parte`, dx);
}
const clases = mkdtempSync(path.join(tmpdir(), 'receptor-'));
try {
  const fuentes = readdirSync(path.join(receptor, 'src', 'lcz')).map((f) => path.join('src', 'lcz', f));
  // «falso» trae las firmas de Android que se usan. Solo ayudan a compilar: al celular va únicamente lcz/.
  execFileSync('javac', ['-encoding', 'UTF-8', '--release', '8', '-Xlint:-options', '-sourcepath', 'falso', '-d', clases, ...fuentes], { cwd: receptor, stdio: 'inherit' });
  execFileSync('java', ['-cp', dx, 'com.android.dx.command.Main', '--dex', `--output=${path.join(vendor, 'receptor', 'receptor.jar')}`, ...readdirSync(path.join(clases, 'lcz')).map((f) => `lcz/${f}`)], { cwd: clases, stdio: 'inherit' });
} finally { rmSync(clases, { recursive: true, force: true }); }
console.log('Receptor listo: vendor/receptor/receptor.jar');
