// Serves the NBOSP tree on localhost so live.html can import the kit as ES
// modules. No dependencies; Node only. Run from anywhere:
//   node tools/novaui-gallery/serve-live.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ALLOWED = ['/js/', '/tools/novaui-gallery/'];
const PORT = Number(process.env.PORT) || 5173;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
};

http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const file = path.resolve(ROOT, `.${pathname}`);
  // Stay inside the tree: a resolved path that escapes ROOT is refused.
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { response.writeHead(403).end('Forbidden'); return; }
  // The page only needs the libraries and the gallery; keys, server code
  // and the rest of the tree are not served even on localhost.
  if (!ALLOWED.some(prefix => pathname.startsWith(prefix))) { response.writeHead(403).end('Forbidden'); return; }
  fs.readFile(file, (error, data) => {
    if (error) { response.writeHead(404).end('Not found'); return; }
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    response.end(data);
  });
}).listen(PORT, '127.0.0.1', () => {
  console.log(`NovaUI gallery: http://127.0.0.1:${PORT}/tools/novaui-gallery/live.html`);
});
