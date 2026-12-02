#!/usr/bin/env node
/*
 * Local preview: builds with your .env, serves dist/ at http://localhost:3000
 * and rebuilds when you save a file.
 *
 *   npm run dev            (or PORT=4000 npm run dev)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT) || 3000;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon'
};

build();

http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  let file = path.normalize(path.join(DIST, p));
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(file) && fs.existsSync(file + '.html')) file += '.html'; // clean URLs, like Vercel
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(PORT, () => {
  console.log(`\n  Survey     http://localhost:${PORT}\n  Dashboard  http://localhost:${PORT}/dashboard\n\n  Watching for changes. Press Ctrl+C to stop.\n`);
});

// Rebuild on save
let timer;
const rebuild = () => { clearTimeout(timer); timer = setTimeout(() => { try { build({ quiet: false }); } catch (e) { console.error(e.message); } }, 150); };
for (const target of ['index.html', 'dashboard.html', 'assets', '.env']) {
  const abs = path.join(ROOT, target);
  if (!fs.existsSync(abs)) continue;
  try { fs.watch(abs, { recursive: fs.statSync(abs).isDirectory() }, rebuild); }
  catch { fs.watch(abs, rebuild); } // older Linux Node without recursive watch
}
