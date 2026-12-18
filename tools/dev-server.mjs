// Servidor local de desenvolvimento (só 127.0.0.1). Serve a pasta do projeto.
// Extra de desenvolvimento: POST /__save/fallback.webp grava a imagem estática do frasco
// (usada quando WebGL ou o GLB não carregam). Nenhum outro arquivo pode ser gravado.
//
// Uso: npm run dev   →   http://127.0.0.1:5173

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 5173);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
};
const SAVABLE = new Set(['fallback.webp']);
// tools/capture.html fica acessível só para gerar a imagem de reserva
const BLOCKED = /^(node_modules|tools\/(?!capture\.html$)|fotos-originais|\.git|\.claude)/;

http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === 'POST' && url.pathname.startsWith('/__save/')) {
    const name = url.pathname.slice('/__save/'.length);
    if (!SAVABLE.has(name)) { res.writeHead(403).end(); return; }
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size > 5e6) req.destroy(); else chunks.push(c); });
    req.on('end', () => {
      fs.writeFileSync(path.join(ROOT, 'assets', name), Buffer.concat(chunks));
      res.writeHead(204).end();
      console.log(`gravado assets/${name} (${(size / 1024).toFixed(0)} KB)`);
    });
    return;
  }
  let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(ROOT, rel);
  if (!file.startsWith(ROOT + path.sep) || BLOCKED.test(rel.replace(/\\/g, '/'))) { res.writeHead(404).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('404'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`Lumi Nails em http://127.0.0.1:${PORT}`));
