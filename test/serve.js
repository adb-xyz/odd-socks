// Tiny static server for local play and tests: `node test/serve.js 8080`
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const root = new URL('..', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
export const serve = (port) => new Promise((ok) => {
  const server = http.createServer(async (req, res) => {
    let path = normalize(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    try {
      const body = await readFile(join(root, path));
      res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
    } catch { res.writeHead(404).end(); }
  }).listen(port, '127.0.0.1', () => ok(server));
});
if (process.argv[1] === new URL(import.meta.url).pathname) serve(Number(process.argv[2]) || 8080).then(() => console.log('http://localhost:' + (process.argv[2] || 8080) + '/?emu=1'));
