// Sert la version navigateur de l'application mobile (apps/mobile/dist-web),
// utilisée uniquement par les tests automatisés. Toute adresse inconnue renvoie
// index.html (navigation gérée par l'application).
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../../apps/mobile/dist-web');
const port = Number(process.env.MOBILE_WEB_PORT ?? 4200);
if (!existsSync(join(root, 'index.html'))) {
  console.error(`Version navigateur de l'application introuvable (${root}) : lancez « pnpm --filter @wcp/mobile build:web ».`);
  process.exit(1);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.css': 'text/css',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
};

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  let file = normalize(join(root, path));
  if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = join(root, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`Application (navigateur de test) : http://127.0.0.1:${port}`));
