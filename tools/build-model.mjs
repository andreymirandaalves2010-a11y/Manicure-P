// Gera assets/product.glb: frasco de esmalte "Lumi" com vidro, esmalte, rótulo,
// tampa com pincel integrado e gotas suspensas. Tudo procedural (sem assets de terceiros).
//
// Uso: npm run build:model
//
// Hierarquia do GLB (os nomes são usados pelo index.html):
//   LumiBottle
//   ├─ Glass      (material Glass: transmissão + IOR + volume)
//   ├─ Polish     (material Polish: rosa com clearcoat; cor trocada pelo site)
//   ├─ Label      (material Label: textura WebP com "Lumi")
//   ├─ Cap        (grupo animável: sobe para mostrar o pincel)
//   │   ├─ Collar, CapBody, Stem, Bristles
//   │   └─ BrushDrop (grupo) → gota na ponta do pincel
//   └─ Drops      (grupo) → Drop_1..Drop_5 (grupos) → malha da gota

import * as THREE from 'three';
import { Document, NodeIO } from '@gltf-transform/core';
import {
  ALL_EXTENSIONS,
  KHRMaterialsTransmission,
  KHRMaterialsIOR,
  KHRMaterialsVolume,
  KHRMaterialsClearcoat,
  EXTTextureWebP,
} from '@gltf-transform/extensions';
import { dedup, prune, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets', 'product.glb');

// ---------------------------------------------------------------- dimensões
const A = 0.38;          // meia-largura do corpo (x)
const B = 0.30;          // meia-profundidade do corpo (z)
const N = 4;             // expoente da superelipse (cantos arredondados, frente plana)
const BODY_TOP = 0.72;   // fim da parede reta
const SEGS = 160;

// ---------------------------------------------------------------- utilidades
const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
function hex(h, a = 1) {
  const n = parseInt(h.replace('#', ''), 16);
  return [srgbToLinear(((n >> 16) & 255) / 255), srgbToLinear(((n >> 8) & 255) / 255), srgbToLinear((n & 255) / 255), a];
}
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

function superPoint(t, a, b, n) {
  const c = Math.cos(t), s = Math.sin(t), e = 2 / n;
  return [a * Math.sign(c) * Math.pow(Math.abs(c), e), b * Math.sign(s) * Math.pow(Math.abs(s), e)];
}

// Superfície de revolução com seção em superelipse variável por linha.
// rows: [{y, a, b, n}], de baixo para cima. Fecha embaixo/em cima com um vértice central.
function superLathe(rows, segs, { closeBottom = true, closeTop = true } = {}) {
  const pos = [];
  const idx = [];
  for (const r of rows) {
    for (let j = 0; j < segs; j++) {
      const t = (j / segs) * Math.PI * 2;
      const [x, z] = superPoint(t, r.a, r.b, r.n);
      pos.push(x, r.y, z);
    }
  }
  for (let r = 0; r < rows.length - 1; r++) {
    for (let j = 0; j < segs; j++) {
      const a = r * segs + j;
      const b = r * segs + ((j + 1) % segs);
      const c = (r + 1) * segs + j;
      const d = (r + 1) * segs + ((j + 1) % segs);
      idx.push(a, c, b, b, c, d);
    }
  }
  if (closeBottom) {
    const ci = pos.length / 3;
    pos.push(0, rows[0].y, 0);
    for (let j = 0; j < segs; j++) idx.push(ci, j, (j + 1) % segs);
  }
  if (closeTop) {
    const ci = pos.length / 3;
    const base = (rows.length - 1) * segs;
    pos.push(0, rows[rows.length - 1].y, 0);
    for (let j = 0; j < segs; j++) idx.push(ci, base + ((j + 1) % segs), base + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return orientOutward(g);
}

// Garante normais para fora (testa um vértice da parede lateral em +x).
function orientOutward(g) {
  const p = g.attributes.position, n = g.attributes.normal;
  let best = -1, bx = -Infinity;
  for (let i = 0; i < p.count; i++) if (p.getX(i) > bx) { bx = p.getX(i); best = i; }
  if (n.getX(best) < 0) {
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
    g.computeVertexNormals();
  }
  return g;
}

// Revolução facetada: lados planos, perfil suave (normais do perfil giradas para o centro da faceta).
function facetedLathe(profile, facets) {
  const pos = [], nor = [], idx = [];
  const half = Math.PI / facets;
  const k = 1 / Math.cos(half); // a face plana fica na distância r do eixo
  const pn = profile.map((p, i) => {
    const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)];
    const tr = b[0] - a[0], ty = b[1] - a[1];
    const l = Math.hypot(tr, ty) || 1;
    return [ty / l, -tr / l];
  });
  for (let f = 0; f < facets; f++) {
    const c = (f / facets) * Math.PI * 2;
    const a0 = c - half, a1 = c + half;
    const base = pos.length / 3;
    for (let i = 0; i < profile.length; i++) {
      const [r, y] = profile[i];
      const [nr, ny] = pn[i];
      for (const ang of [a0, a1]) {
        pos.push(r * k * Math.cos(ang), y, r * k * Math.sin(ang));
        nor.push(nr * Math.cos(c), ny, nr * Math.sin(c));
      }
    }
    for (let i = 0; i < profile.length - 1; i++) {
      const v0 = base + i * 2, v1 = v0 + 1, v2 = v0 + 2, v3 = v0 + 3;
      idx.push(v0, v2, v1, v1, v2, v3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  // confere orientação (normal da 1ª faceta aponta para +x)
  const test = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const P = (i) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const mid = Math.floor(profile.length / 2);
  const [i0, i1, i2] = [mid * 2, mid * 2 + 2, mid * 2 + 1];
  e1.subVectors(P(i1), P(i0)); e2.subVectors(P(i2), P(i0)); test.crossVectors(e1, e2);
  if (test.x < 0) {
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  }
  return g;
}

function smoothLathe(profile, segs) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y));
  const g = new THREE.LatheGeometry(pts, segs);
  g.deleteAttribute('uv');
  const m = BufferGeometryUtilsMerge(g);
  m.computeVertexNormals();
  return orientOutwardLathe(m);
}

// LatheGeometry duplica a costura; solda para sombrear sem emenda.
function BufferGeometryUtilsMerge(g) {
  const p = g.attributes.position;
  const map = new Map(), remap = [], out = [];
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(5)},${p.getY(i).toFixed(5)},${p.getZ(i).toFixed(5)}`;
    if (!map.has(key)) { map.set(key, out.length / 3); out.push(p.getX(i), p.getY(i), p.getZ(i)); }
    remap[i] = map.get(key);
  }
  const src = g.index ? g.index.array : [...Array(p.count).keys()];
  const idx = [];
  for (let i = 0; i < src.length; i += 3) {
    const a = remap[src[i]], b = remap[src[i + 1]], c = remap[src[i + 2]];
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  m.setIndex(idx);
  return m;
}

function orientOutwardLathe(g) {
  // vértice mais distante do eixo deve ter normal radial para fora
  const p = g.attributes.position, n = g.attributes.normal;
  let best = 0, br = -1;
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    if (r > br) { br = r; best = i; }
  }
  const dot = n.getX(best) * p.getX(best) + n.getZ(best) * p.getZ(best);
  if (dot < 0) {
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
    g.computeVertexNormals();
  }
  return g;
}

function arc(n, f) { const out = []; for (let k = 0; k <= n; k++) out.push(f((k / n) * Math.PI / 2)); return out; }

// ---------------------------------------------------------------- vidro
function glassRows() {
  const rows = [];
  const e = 0.075;                       // raio do canto inferior
  arc(10, (p) => rows.push({ y: e * (1 - Math.cos(p)), a: A - e * (1 - Math.sin(p)), b: B - e * (1 - Math.sin(p)), n: N }));
  for (const y of [0.2, 0.35, 0.5, 0.62]) rows.push({ y, a: A, b: B, n: N });
  const rs = 0.095;                      // ombro
  arc(14, (p) => p > 0 && rows.push({ y: BODY_TOP + rs * Math.sin(p), a: A - rs * (1 - Math.cos(p)), b: B - rs * (1 - Math.cos(p)), n: N }));
  // topo do ombro curvando até o gargalo (seção vira círculo)
  const top = BODY_TOP + rs, a0 = A - rs, b0 = B - rs, rn = 0.14;
  for (let k = 1; k <= 10; k++) {
    const t = k / 10, s = smooth(t);
    rows.push({ y: top + 0.035 * Math.sin(t * Math.PI / 2), a: lerp(a0, rn, s), b: lerp(b0, rn, s), n: lerp(N, 2, s) });
  }
  const ny = top + 0.035;
  rows.push({ y: ny + 0.008, a: 0.132, b: 0.132, n: 2 });
  rows.push({ y: ny + 0.02, a: 0.126, b: 0.126, n: 2 });
  rows.push({ y: 0.985, a: 0.125, b: 0.125, n: 2 });
  rows.push({ y: 1.0, a: 0.12, b: 0.12, n: 2 });
  rows.push({ y: 1.006, a: 0.105, b: 0.105, n: 2 });
  return rows;
}

// ---------------------------------------------------------------- esmalte (dentro do vidro)
const FILL = 0.6;
function polishRows() {
  const rows = [];
  const inset = 0.045, base = 0.115, e = 0.05, et = 0.018;
  const a = A - inset, b = B - inset;
  arc(8, (p) => rows.push({ y: base + e * (1 - Math.cos(p)), a: a - e * (1 - Math.sin(p)), b: b - e * (1 - Math.sin(p)), n: N }));
  for (const y of [0.3, 0.45]) rows.push({ y, a, b, n: N });
  arc(6, (p) => p > 0 && rows.push({ y: FILL - et + et * Math.sin(p), a: a - et * (1 - Math.cos(p)), b: b - et * (1 - Math.cos(p)), n: N }));
  return rows;
}

// ---------------------------------------------------------------- rótulo
const LABEL = { x: 0.27, y0: 0.2, y1: 0.56, off: 0.0035 };
function labelGeometry() {
  const nx = 64, ny = 6, pos = [], uv = [], idx = [];
  for (let j = 0; j <= ny; j++) {
    const v = j / ny, y = lerp(LABEL.y0, LABEL.y1, v);
    for (let i = 0; i <= nx; i++) {
      const u = i / nx, x = lerp(-LABEL.x, LABEL.x, u);
      const z = B * Math.pow(1 - Math.pow(Math.abs(x / A), N), 1 / N) + LABEL.off;
      pos.push(x, y, z);
      uv.push(u, 1 - v); // glTF: origem da UV no topo da imagem
    }
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (g.attributes.normal.getZ(0) < 0) {
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
    g.computeVertexNormals();
  }
  return g;
}

async function labelTexture() {
  GlobalFonts.registerFromPath(path.join(ROOT, 'tools/fonts-src/KaushanScript-400.ttf'), 'Kaushan Script');
  GlobalFonts.registerFromPath(path.join(ROOT, 'tools/fonts-src/DMSans-500.ttf'), 'DM Sans');
  const W = 1536, H = 1024;
  const cv = createCanvas(W, H);
  const g = cv.getContext('2d');
  const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  rr(6, 6, W - 12, H - 12, 90);
  g.fillStyle = '#FFF0F3';
  g.fill();
  rr(44, 44, W - 88, H - 88, 60);
  g.strokeStyle = 'rgba(122,31,61,0.32)';
  g.lineWidth = 5;
  g.stroke();
  // marca
  g.fillStyle = '#7A1F3D';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = '470px "Kaushan Script"';
  g.fillText('Lumi', W / 2 + 10, 600);
  // pincelada sob a marca
  g.strokeStyle = '#E83C78';
  g.lineCap = 'round';
  g.lineWidth = 26;
  g.beginPath();
  g.moveTo(430, 720);
  g.bezierCurveTo(640, 650, 900, 790, 1110, 700);
  g.stroke();
  g.fillStyle = '#7A1F3D';
  g.font = '500 70px "DM Sans"';
  g.letterSpacing = '22px';
  g.fillText('nails', W / 2 + 11, 890);
  const webp = await cv.encode('webp', 92);
  return { webp, W, H };
}

// ---------------------------------------------------------------- tampa, pincel, gotas
function capProfile() {
  const p = [[0.0, 1.03], [0.148, 1.03], [0.153, 1.036], [0.153, 1.06]];
  for (let k = 1; k <= 8; k++) p.push([lerp(0.153, 0.146, k / 8), lerp(1.06, 1.5, k / 8)]);
  const r = 0.05, cy = 1.55 - r, cx = 0.146 - r;
  arc(10, (a) => a > 0 && p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]));
  p.push([0.0, 1.55]);
  return p;
}

function collarProfile() {
  return [[0.0, 0.962], [0.15, 0.962], [0.158, 0.966], [0.162, 0.974], [0.162, 1.022], [0.158, 1.029], [0.15, 1.033], [0.0, 1.033]];
}

function bristlesGeometry() {
  const p = [];
  // ponta arredondada embaixo (y=0.125) alargando até 0.048 e afinando no topo
  arc(8, (a) => p.push([0.03 * Math.sin(a), 0.155 - 0.03 * Math.cos(a)]));
  p.push([0.045, 0.2], [0.05, 0.24], [0.046, 0.29], [0.034, 0.33], [0.024, 0.35], [0.0, 0.355]);
  const g = smoothLathe(p, 48);
  g.scale(1.45, 1, 0.62);
  g.computeVertexNormals();
  return g;
}

function stemGeometry() {
  const g = new THREE.CylinderGeometry(0.021, 0.023, 0.7, 24, 1, false);
  g.translate(0, 0.34 + 0.35, 0);
  g.deleteAttribute('uv');
  return g;
}

// gota: ponta para cima, base redonda. Altura total ~2.6 * r com r = 1.
function dropGeometry(pointUp = true) {
  const p = [];
  const m = 1.35;
  for (let k = 0; k <= 40; k++) {
    const t = (k / 40) * Math.PI;
    const x = Math.sin(t) * Math.pow(Math.sin(t / 2), m);
    const y = Math.cos(t) * 1.25;
    p.push([x, pointUp ? y : -y]);
  }
  if (!pointUp) p.reverse();
  // LatheGeometry espera o perfil de baixo para cima
  p.sort((a, b) => a[1] - b[1]);
  const g = smoothLathe(p, 40);
  return g;
}

// ---------------------------------------------------------------- montagem glTF
function addMesh(doc, buffer, name, geom, material) {
  const prim = doc.createPrimitive().setMaterial(material);
  const P = geom.attributes.position.array;
  prim.setAttribute('POSITION', doc.createAccessor(name + '_pos').setType('VEC3').setArray(new Float32Array(P)).setBuffer(buffer));
  prim.setAttribute('NORMAL', doc.createAccessor(name + '_nor').setType('VEC3').setArray(new Float32Array(geom.attributes.normal.array)).setBuffer(buffer));
  if (geom.attributes.uv) prim.setAttribute('TEXCOORD_0', doc.createAccessor(name + '_uv').setType('VEC2').setArray(new Float32Array(geom.attributes.uv.array)).setBuffer(buffer));
  const ix = geom.index.array;
  const IndexArray = P.length / 3 > 65535 ? Uint32Array : Uint16Array;
  prim.setIndices(doc.createAccessor(name + '_idx').setType('SCALAR').setArray(new IndexArray(ix)).setBuffer(buffer));
  return doc.createMesh(name).addPrimitive(prim);
}

async function main() {
  const doc = new Document();
  doc.getRoot().getAsset().generator = 'Lumi Nails tools/build-model.mjs';
  const buffer = doc.createBuffer();

  const transmission = doc.createExtension(KHRMaterialsTransmission);
  const ior = doc.createExtension(KHRMaterialsIOR);
  const volume = doc.createExtension(KHRMaterialsVolume);
  const clearcoat = doc.createExtension(KHRMaterialsClearcoat);
  doc.createExtension(EXTTextureWebP).setRequired(true);

  // materiais
  const mGlass = doc.createMaterial('Glass')
    .setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.06).setDoubleSided(true)
    .setExtension('KHR_materials_transmission', transmission.createTransmission().setTransmissionFactor(1))
    .setExtension('KHR_materials_ior', ior.createIOR().setIOR(1.5))
    .setExtension('KHR_materials_volume', volume.createVolume().setThicknessFactor(0.06).setAttenuationDistance(1.5).setAttenuationColor(hex('#FFF2F6').slice(0, 3)));
  const mPolish = doc.createMaterial('Polish')
    .setBaseColorFactor(hex('#E83C78')).setMetallicFactor(0).setRoughnessFactor(0.22)
    .setExtension('KHR_materials_clearcoat', clearcoat.createClearcoat().setClearcoatFactor(1).setClearcoatRoughnessFactor(0.04));
  const mCap = doc.createMaterial('Cap')
    .setBaseColorFactor(hex('#2B0A17')).setMetallicFactor(0).setRoughnessFactor(0.3)
    .setExtension('KHR_materials_clearcoat', clearcoat.createClearcoat().setClearcoatFactor(1).setClearcoatRoughnessFactor(0.06));
  const mCollar = doc.createMaterial('Collar')
    .setBaseColorFactor(hex('#E9B7AA')).setMetallicFactor(1).setRoughnessFactor(0.26);
  const mStem = doc.createMaterial('Stem')
    .setBaseColorFactor(hex('#1E0A12')).setMetallicFactor(0).setRoughnessFactor(0.4);

  const { webp } = await labelTexture();
  fs.writeFileSync(path.join(ROOT, 'tools', 'label-preview.webp'), webp);
  const tex = doc.createTexture('LabelTex').setMimeType('image/webp').setImage(new Uint8Array(webp)).setURI('label.webp');
  const mLabel = doc.createMaterial('Label')
    .setBaseColorFactor([1, 1, 1, 1]).setBaseColorTexture(tex).setMetallicFactor(0).setRoughnessFactor(0.42)
    .setAlphaMode('MASK').setAlphaCutoff(0.5);

  // malhas
  const meshGlass = addMesh(doc, buffer, 'Glass', superLathe(glassRows(), SEGS), mGlass);
  const meshPolish = addMesh(doc, buffer, 'Polish', superLathe(polishRows(), SEGS), mPolish);
  const meshLabel = addMesh(doc, buffer, 'Label', labelGeometry(), mLabel);
  const meshCap = addMesh(doc, buffer, 'CapBody', facetedLathe(capProfile(), 16), mCap);
  const meshCollar = addMesh(doc, buffer, 'Collar', smoothLathe(collarProfile(), 64), mCollar);
  const meshStem = addMesh(doc, buffer, 'Stem', stemGeometry(), mStem);
  const meshBristles = addMesh(doc, buffer, 'Bristles', bristlesGeometry(), mPolish);
  const meshDrop = addMesh(doc, buffer, 'Drop', dropGeometry(true), mPolish);
  const meshHang = addMesh(doc, buffer, 'HangingDrop', dropGeometry(false), mPolish);

  const scene = doc.createScene('Scene');
  const root = doc.createNode('LumiBottle');
  scene.addChild(root);
  root.addChild(doc.createNode('Glass').setMesh(meshGlass));
  root.addChild(doc.createNode('Polish').setMesh(meshPolish));
  root.addChild(doc.createNode('Label').setMesh(meshLabel));

  const cap = doc.createNode('Cap');
  root.addChild(cap);
  cap.addChild(doc.createNode('Collar').setMesh(meshCollar));
  cap.addChild(doc.createNode('CapBody').setMesh(meshCap));
  cap.addChild(doc.createNode('Stem').setMesh(meshStem));
  cap.addChild(doc.createNode('Bristles').setMesh(meshBristles));
  const brushDrop = doc.createNode('BrushDrop').setTranslation([0, 0.1, 0]).setScale([0.034, 0.034, 0.034]);
  brushDrop.addChild(doc.createNode('BrushDropMesh').setMesh(meshHang));
  cap.addChild(brushDrop);

  const drops = doc.createNode('Drops');
  root.addChild(drops);
  const dropDefs = [
    [0.66, 0.98, 0.16, 0.07],
    [-0.62, 0.52, 0.22, 0.056],
    [0.54, 0.24, -0.18, 0.046],
    [-0.5, 1.3, -0.12, 0.04],
    [0.34, 1.62, 0.22, 0.03],
  ];
  dropDefs.forEach(([x, y, z, r], i) => {
    const d = doc.createNode(`Drop_${i + 1}`).setTranslation([x, y, z]).setScale([r, r, r]);
    d.addChild(doc.createNode(`DropMesh_${i + 1}`).setMesh(meshDrop));
    drops.addChild(d);
  });

  await MeshoptEncoder.ready;
  await doc.transform(
    dedup(),
    prune(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizeNormal: 12, quantizePosition: 14, quantizeTexcoord: 12 }),
  );

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  // textura embutida no GLB
  tex.setURI('');
  const glb = await io.writeBinary(doc);
  fs.writeFileSync(OUT, glb);
  console.log(`product.glb: ${(glb.byteLength / 1024).toFixed(1)} KB`);
}

main().catch((e) => { console.error(e); process.exit(1); });
