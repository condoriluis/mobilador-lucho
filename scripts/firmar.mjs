// Firma de código para Windows, con el mismo esquema que electron-builder: WIN_CSC_LINK lleva el certificado
// (.pfx en base64, o la ruta a un archivo) y WIN_CSC_KEY_PASSWORD su clave. Sin certificado no se firma nada
// y Windows avisa de «editor desconocido». Usa osslsigncode, que funciona en Linux, Mac y Windows.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const SELLO = 'http://timestamp.digicert.com'; // el sello de tiempo mantiene válida la firma cuando el certificado caduque

export const hayCertificado = () => !!process.env.WIN_CSC_LINK;

/** Firma los archivos dados, en su sitio. Devuelve false si no hay certificado. */
export function firmar(archivos, { sello = SELLO } = {}) {
  const enlace = process.env.WIN_CSC_LINK;
  if (!enlace) return false;
  const carpeta = mkdtempSync(path.join(tmpdir(), 'firma-'));
  try {
    const pfx = existsSync(enlace) ? enlace : path.join(carpeta, 'certificado.pfx');
    if (pfx !== enlace) writeFileSync(pfx, Buffer.from(enlace.replace(/^data:[^,]*,/, ''), 'base64'), { mode: 0o600 });
    // La clave va en un archivo y no en la línea de órdenes, donde otros procesos podrían leerla.
    const clave = path.join(carpeta, 'clave');
    writeFileSync(clave, process.env.WIN_CSC_KEY_PASSWORD || '', { mode: 0o600 });
    for (const archivo of archivos) {
      const firmado = `${archivo}.firmado`;
      execFileSync('osslsigncode', ['sign', '-pkcs12', pfx, '-readpass', clave, '-n', 'Mobilador USB', '-h', 'sha256',
        ...(sello ? ['-ts', sello] : []), '-in', archivo, '-out', firmado], { stdio: ['ignore', 'ignore', 'inherit'] });
      renameSync(firmado, archivo);
      console.log(`Firmado: ${path.basename(archivo)}`);
    }
    return true;
  } finally { rmSync(carpeta, { recursive: true, force: true }); }
}
