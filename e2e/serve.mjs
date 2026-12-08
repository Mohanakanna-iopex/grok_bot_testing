import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../out/', import.meta.url));
const port = Number(process.env.PORT || 4173);
const base = '/grok_bot_testing';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function fileFor(urlPath) {
  const pathname = decodeURIComponent(urlPath.split('?')[0]);
  if (pathname !== base && !pathname.startsWith(base + '/')) {
    return null;
  }
  let relative = pathname.slice(base.length).replace(/^\/+/, '');
  if (relative === '' || relative.endsWith('/')) {
    relative += 'index.html';
  }
  const full = normalize(join(root, relative));
  const rootPrefix = root.endsWith(sep) ? root : root + sep;
  if (full !== root && !full.startsWith(rootPrefix)) {
    return null;
  }
  return full;
}

const server = createServer(async (request, response) => {
  const target = fileFor(request.url || '/');
  if (!target) {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not found');
    return;
  }
  try {
    const body = await readFile(target);
    const type = types[extname(target)] || 'application/octet-stream';
    response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
    response.end(body);
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  }
});

server.listen(port, '127.0.0.1', () => {
  process.stdout.write('Serving out/ at http://127.0.0.1:' + port + base + '/\n');
});
