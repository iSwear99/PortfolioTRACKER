// Vyzkoušení na tomto počítači: node --use-system-ca worker/mistni.mjs, pak http://localhost:8765/v1.3/
// Spustí stránky ze složky docs i službu živých cen. (http.server z Pythonu tu ve Windows
// občas nedoslal konec velké stránky a náhled uvízl na načítání.)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import sluzba from './ceny.js';

const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));
const TYPY = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

createServer(async (q, s) => {
  try {
    let cesta = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (cesta.endsWith('/')) cesta += 'index.html';
    const soubor = normalize(join(DOCS, cesta));
    if (!soubor.startsWith(DOCS)) throw new Error('mimo docs');
    const obsah = await readFile(soubor);
    s.writeHead(200, { 'Content-Type': `${TYPY[extname(soubor)] ?? 'application/octet-stream'}; charset=utf-8`, 'Content-Length': obsah.length, 'Cache-Control': 'no-cache' }).end(obsah);
  } catch { s.writeHead(404).end(); }
}).listen(8765, '127.0.0.1', () => console.log('Stránky: http://localhost:8765/v1.3/'));

createServer(async (q, s) => {
  const r = await sluzba.fetch(new Request(`http://127.0.0.1:8787${q.url}`, { method: q.method, headers: q.headers }));
  s.writeHead(r.status, Object.fromEntries(r.headers)).end(await r.text());
  console.log(new Date().toLocaleTimeString('cs-CZ'), 'ceny', r.status);
}).listen(8787, '127.0.0.1', () => console.log('Živé ceny: http://127.0.0.1:8787'));
