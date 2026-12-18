// Gera assets/props.png (1024 × 1024, transparente, grade 2 × 2) a partir de fotos reais
// da Unsplash (licença Unsplash: uso comercial permitido, crédito opcional — registrado em
// licencas.json). Os originais ficam intactos em fotos-originais/; os recortes tratados vão
// para fotos-tratadas/.
//
// Tratamento aplicado: recorte de enquadramento, remoção de fundo (modelo local
// @imgly/background-removal-node, roda offline), esmaecimento do antebraço na foto da mão e
// redimensionamento. Nenhuma cor, forma ou elemento do objeto é alterado.
//
// Uso: node tools/build-sprite.mjs

import { createRequire } from 'node:module';
import { removeBackground } from '@imgly/background-removal-node';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// usa a mesma cópia do sharp que a ferramenta de recorte (duas cópias da libvips no mesmo processo travam)
const req = createRequire(createRequire(import.meta.url).resolve('@imgly/background-removal-node'));
const sharp = req('sharp');
const SRC = path.join(ROOT, 'fotos-originais');
const OUT = path.join(ROOT, 'fotos-tratadas');
fs.mkdirSync(OUT, { recursive: true });

const CELL = 512;
// O modelo de recorte funciona melhor com a foto inteira: recorta o fundo da foto toda e só
// depois enquadra. crop em frações da foto: [x0, y0, x1, y1]; fades suavizam bordas cortadas.
const ITEMS = [
  // exclude: retângulos (frações da foto) removidos do recorte — ex.: o frasco ao lado da tampa
  { key: 'pincel', file: 'unsplash-hDt0EjyyYjM-marissadekogel.jpg', crop: [0.32, 0.715, 0.725, 0.955], margin: 0.06, exclude: [[0.2, 0.3, 0.43, 0.862]], largestOnly: true },
  { key: 'lixa', file: 'unsplash-vZrRwTOrIL0-pixelesse.jpg', crop: [0.485, 0.425, 0.795, 0.785], margin: 0.1, largestOnly: true },
  { key: 'mao', file: 'unsplash-Xf7o2W7qgP0-element5digital.jpg', crop: [0.13, 0.16, 0.84, 1.0], margin: 0.03, fade: { bottom: 0.3 } },
  { key: 'gota', file: 'unsplash-SbBsIOP8mqg-anamariacalugar.jpg', crop: [0.2, 0.395, 0.63, 0.645], margin: 0.08, largestOnly: true,
    // remove o cabo do pincel que encosta na boca do frasco: dentro da região, só fica o que
    // está dentro da elipse da boca (com borda suave)
    keepEllipse: { cx: 0.43, cy: 0.49, rx: 0.226, ry: 0.094, region: [0.0, 0.53, 0.372, 0.7] } },
];

const ease = (t) => t * t * (3 - 2 * t);

// mantém só a maior região conectada (remove farpas e pedaços de outros objetos)
function keepLargest(data, w, h) {
  const lab = new Int32Array(w * h).fill(-1);
  const sizes = [];
  const stack = [];
  for (let i = 0; i < w * h; i++) {
    if (lab[i] !== -1 || data[i * 4 + 3] < 40) continue;
    const id = sizes.length; let n = 0;
    lab[i] = id; stack.push(i);
    while (stack.length) {
      const p = stack.pop(); n++;
      const x = p % w, y = (p - x) / w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
        if (q >= 0 && lab[q] === -1 && data[q * 4 + 3] >= 40) { lab[q] = id; stack.push(q); }
      }
    }
    sizes.push(n);
  }
  const best = sizes.indexOf(Math.max(...sizes));
  // pixels de borda fraca (alfa < 40) ficam se estiverem colados à região principal
  for (let i = 0; i < w * h; i++) {
    if (lab[i] === best) continue;
    if (lab[i] === -1 && data[i * 4 + 3] > 0) {
      const x = i % w, y = (i - x) / w;
      const near = (x > 0 && lab[i - 1] === best) || (x < w - 1 && lab[i + 1] === best) || (y > 0 && lab[i - w] === best) || (y < h - 1 && lab[i + w] === best);
      if (near) continue;
    }
    data[i * 4 + 3] = 0;
  }
}

async function cutout(item) {
  const full = await sharp(path.join(SRC, item.file)).resize({ width: 1800, withoutEnlargement: true }).png().toBuffer();
  const blob = await removeBackground(new Blob([full], { type: 'image/png' }), {
    model: 'medium',
    output: { format: 'image/png', quality: 1 },
  });
  const seg = Buffer.from(await blob.arrayBuffer());
  const { width: W, height: H } = await sharp(seg).metadata();
  const [x0, y0, x1, y1] = item.crop;
  const left = Math.round(x0 * W), top = Math.round(y0 * H);
  const width = Math.round((x1 - x0) * W), height = Math.round((y1 - y0) * H);
  const { data, info } = await sharp(seg).extract({ left, top, width, height }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

  for (const [ex0, ey0, ex1, ey1] of item.exclude || []) {
    const ax = Math.max(0, Math.round(ex0 * W) - left), bx = Math.min(info.width, Math.round(ex1 * W) - left);
    const ay = Math.max(0, Math.round(ey0 * H) - top), by = Math.min(info.height, Math.round(ey1 * H) - top);
    for (let y = ay; y < by; y++) for (let x = ax; x < bx; x++) data[(y * info.width + x) * 4 + 3] = 0;
  }
  if (item.keepEllipse) {
    const e = item.keepEllipse;
    for (let y = 0; y < info.height; y++) {
      const fy = (y + top) / H;
      for (let x = 0; x < info.width; x++) {
        const fx = (x + left) / W;
        if (fx < e.region[0] || fx > e.region[2] || fy < e.region[1] || fy > e.region[3]) continue;
        const d = Math.hypot((fx - e.cx) / e.rx, (fy - e.cy) / e.ry);
        data[(y * info.width + x) * 4 + 3] *= 1 - ease(Math.min(1, Math.max(0, (d - 0.97) / 0.06)));
      }
    }
  }
  if (item.largestOnly) keepLargest(data, info.width, info.height);

  // esmaece bordas cortadas (antebraço, cabo do pincel) para não terminar em linha reta
  const f = item.fade || {};
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      let k = 1;
      if (f.bottom) k *= 1 - ease(Math.max(0, (y / info.height - (1 - f.bottom)) / f.bottom));
      if (f.right) k *= 1 - ease(Math.max(0, (x / info.width - (1 - f.right)) / f.right));
      if (f.left) k *= 1 - ease(Math.max(0, (f.left - x / info.width) / f.left));
      if (k < 1) data[(y * info.width + x) * 4 + 3] *= k;
    }
  }
  // limpa ruído de alfa muito baixo
  for (let i = 3; i < data.length; i += 4) if (data[i] < 8) data[i] = 0;
  let png = await sharp(data, { raw: info }).png().toBuffer();
  png = await sharp(png).trim({ threshold: 1 }).png().toBuffer();
  fs.writeFileSync(path.join(OUT, `${item.key}.png`), png);
  return png;
}

async function fitCell(png, margin) {
  const inner = Math.round(CELL * (1 - margin * 2));
  return sharp(png)
    .resize({ width: inner, height: inner, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .extend({ top: (CELL - inner) >> 1, bottom: CELL - inner - ((CELL - inner) >> 1), left: (CELL - inner) >> 1, right: CELL - inner - ((CELL - inner) >> 1), background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

const cells = [];
for (const item of ITEMS) {
  const t0 = Date.now();
  const cut = await cutout(item);
  cells.push(await fitCell(cut, item.margin));
  console.log(`${item.key}: recortado em ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

const sprite = await sharp({ create: { width: CELL * 2, height: CELL * 2, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(cells.map((input, i) => ({ input, left: (i % 2) * CELL, top: Math.floor(i / 2) * CELL })))
  .png({ palette: true, quality: 95, effort: 10, dither: 1 }) // paleta: ~130 KB sem perda visível no tamanho exibido
  .toBuffer();
fs.writeFileSync(path.join(ROOT, 'assets', 'props.png'), sprite);

// prévia sobre o fundo da página (só conferência)
const preview = await sharp({ create: { width: CELL * 2, height: CELL * 2, channels: 4, background: '#F4A3B8' } })
  .composite([{ input: sprite }])
  .jpeg({ quality: 85 })
  .toBuffer();
fs.writeFileSync(path.join(ROOT, 'tools', 'props-onstage.jpg'), preview);
console.log(`assets/props.png: ${(sprite.length / 1024).toFixed(0)} KB`);
