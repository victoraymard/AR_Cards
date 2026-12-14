// Serveur local de développement : sert docs/ sur http://localhost:8123
// et enregistre les cibles compilées par docs/tools/compile.html?c=<carte>.
// Usage : node tools/dev-server.mjs
import { createServer } from 'node:http';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../docs', import.meta.url)));
const port = Number(process.env.PORT) || 8123;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.glb': 'model/gltf-binary', '.mind': 'application/octet-stream',
};

const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
const maxUpload = 50 * 1024 * 1024;

async function handle(req, res) {
  // Refuse les requêtes envoyées par un autre site ouvert dans le navigateur.
  const { host, origin } = req.headers;
  if (!hosts.includes(host) || (origin && !hosts.some((h) => origin === `http://${h}`))) {
    return res.writeHead(403).end();
  }
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'POST' && url.pathname === '/__save-target') {
    const card = url.searchParams.get('c') ?? '';
    const all = url.searchParams.has('all');
    if (!all && !/^[a-z0-9_-]+$/i.test(card)) return res.writeHead(400).end('bad card');
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > maxUpload) return res.writeHead(413).end();
      chunks.push(chunk);
    }
    await writeFile(join(root, 'cards', ...(all ? ['all.mind'] : [card, 'target.mind'])), Buffer.concat(chunks));
    return res.writeHead(200).end('ok');
  }

  let file = normalize(join(root, decodeURIComponent(url.pathname)));
  if (file !== root && !file.startsWith(root + sep)) return res.writeHead(403).end();
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    const body = await readFile(file);
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    const headers = { 'Content-Type': types[extname(file)] ?? 'application/octet-stream',
      'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
    if (range) { // Safari exige les requêtes partielles pour lire une vidéo
      const start = Number(range[1]);
      const end = range[2] ? Number(range[2]) : body.length - 1;
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${body.length}` });
      return res.end(body.subarray(start, end + 1));
    }
    res.writeHead(200, headers).end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
}

createServer((req, res) => {
  handle(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(400);
    res.end();
  });
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
