// Genera build/icon.ico y web/icono.png a partir de build/icono.svg (necesita Playwright; solo se usa al cambiar el icono).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, writeFileSync } from 'node:fs';
const svg = readFileSync(new URL('../build/icono.svg', import.meta.url), 'utf8');
const navegador = await chromium.launch();
const pagina = await navegador.newPage();
const imagenes = [];
for (const lado of [16, 24, 32, 48, 64, 256]) {
  await pagina.setViewportSize({ width: lado, height: lado });
  await pagina.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${lado}px;height:${lado}px}</style>${svg}`);
  imagenes.push({ lado, png: await pagina.screenshot({ omitBackground: true }) });
}
await navegador.close();
const cabeza = Buffer.alloc(6 + 16 * imagenes.length);
cabeza.writeUInt16LE(1, 2); cabeza.writeUInt16LE(imagenes.length, 4);
let lugar = cabeza.length;
imagenes.forEach(({ lado, png }, i) => {
  const o = 6 + 16 * i;
  cabeza[o] = lado % 256; cabeza[o + 1] = lado % 256;
  cabeza.writeUInt16LE(1, o + 4); cabeza.writeUInt16LE(32, o + 6);
  cabeza.writeUInt32LE(png.length, o + 8); cabeza.writeUInt32LE(lugar, o + 12);
  lugar += png.length;
});
writeFileSync(new URL('../build/icon.ico', import.meta.url), Buffer.concat([cabeza, ...imagenes.map((i) => i.png)]));
writeFileSync(new URL('../web/icono.png', import.meta.url), imagenes.at(-1).png);
