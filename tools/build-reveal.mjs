// Gera as imagens da seção "papel rasgado" e do formulário a partir das fotos de unhas
// fornecidas e autorizadas pelo cliente (fotos-originais/cliente-unhas-*):
//   assets/reveal/art-desktop.webp  1920×1200  mosaico com as 4 fotos lado a lado
//   assets/reveal/art-mobile.webp   1080×1500  mosaico 2 × 2
//   assets/inspiracoes/*.webp       600×800, usadas no formulário
// Tratamento: só enquadramento, redimensionamento e compressão.
//
// Uso: node tools/build-reveal.mjs

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(createRequire(import.meta.url).resolve('@imgly/background-removal-node'));
const sharp = req('sharp');
const SRC = path.join(ROOT, 'fotos-originais');
const OUT = path.join(ROOT, 'assets', 'reveal');
const INSP = path.join(ROOT, 'assets', 'inspiracoes');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(INSP, { recursive: true });

const PHOTOS = [
  ['cliente-unhas-oliva-dourado.webp', 'oliva-e-dourado.webp'],
  ['cliente-unhas-azul.jpg', 'azul-serenidade.webp'],
  ['cliente-unhas-bordo.jpg', 'ombre-bordo.webp'],
  ['cliente-unhas-marinho.jpg', 'francesinha-marinho.webp'],
];

// a foto oliva tem uma moldura cinza de captura de tela: recorta antes
async function source(file) {
  const p = path.join(SRC, file);
  if (!file.includes('oliva')) return sharp(p);
  const { width, height } = await sharp(p).metadata();
  return sharp(p).extract({ left: 0, top: Math.round(height * 0.075), width, height: Math.round(height * 0.86) });
}
const tile = async (file, w, h) => (await source(file)).resize(w, h, { fit: 'cover', position: 'attention' }).toBuffer();

async function mosaic(W, H, cols, rows, gap, out) {
  const tw = Math.floor((W - gap * (cols - 1)) / cols), th = Math.floor((H - gap * (rows - 1)) / rows);
  const parts = await Promise.all(PHOTOS.map(async ([f], i) => ({
    input: await tile(f, tw, th), left: (i % cols) * (tw + gap), top: Math.floor(i / cols) * (th + gap),
  })));
  const buf = await sharp({ create: { width: W, height: H, channels: 3, background: '#EFE6D6' } })
    .composite(parts).webp({ quality: 80, effort: 6 }).toBuffer();
  fs.writeFileSync(path.join(OUT, out), buf);
  console.log(`reveal/${out}: ${(buf.length / 1024).toFixed(0)} KB`);
}
await mosaic(1920, 1200, 4, 1, 10, 'art-desktop.webp');
await mosaic(1080, 1500, 2, 2, 8, 'art-mobile.webp');

for (const [src, out] of PHOTOS) {
  const buf = await (await source(src)).resize(600, 800, { fit: 'cover', position: 'attention' }).webp({ quality: 76, effort: 6 }).toBuffer();
  fs.writeFileSync(path.join(INSP, out), buf);
  console.log(`inspiracoes/${out}: ${(buf.length / 1024).toFixed(0)} KB`);
}
