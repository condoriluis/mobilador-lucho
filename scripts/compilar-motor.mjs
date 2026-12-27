// Compila el motor nativo de Windows (carpeta motor/) en vendor/motor/motor.exe.
// En Linux hace falta gcc-mingw-w64-x86-64; en Windows, el gcc de MinGW.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const antes = process.platform === 'win32' ? '' : 'x86_64-w64-mingw32-';
const destino = path.join(raiz, 'vendor', 'motor');
fs.mkdirSync(destino, { recursive: true });
const correr = (programa, args) => execFileSync(antes + programa, args, { cwd: path.join(raiz, 'motor'), stdio: 'inherit' });
const recursos = path.join(destino, 'motor.res');
correr('windres', ['motor.rc', '-O', 'coff', '-o', recursos]);
// Sin consola (-mwindows) y sin depender de ninguna DLL de MinGW (-static).
correr('gcc', ['-O2', '-Wall', '-Wextra', '-s', '-static', '-mwindows', 'motor.c', 'nucleo.c', recursos, '-o', path.join(destino, 'motor.exe'), '-lws2_32', '-lwinmm']);
correr('gcc', ['-O2', '-Wall', '-Wextra', '-s', '-static', '-shared', 'lector.c', '-o', path.join(destino, 'lector.dll')]);
fs.rmSync(recursos);
console.log('Motor listo: vendor/motor/motor.exe y lector.dll');
