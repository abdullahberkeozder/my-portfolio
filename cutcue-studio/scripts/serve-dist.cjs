const { createReadStream } = require('node:fs');
const { stat } = require('node:fs/promises');
const { createServer } = require('node:http');
const { extname, isAbsolute, relative, resolve, sep } = require('node:path');

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

function createStaticServer(directory, onResponse) {
  const root = resolve(directory);

  return createServer(async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      const path = resolve(root, pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, ''));
      const relativePath = relative(root, path);
      if (relativePath === '..' || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
        response.writeHead(403).end();
        return;
      }
      const info = await stat(path);
      if (!info.isFile()) {
        response.writeHead(404).end();
        return;
      }

      const headers = {
        'Content-Type': mimeTypes[extname(path).toLowerCase()] ?? 'application/octet-stream',
        'Accept-Ranges': 'bytes',
      };
      let start = 0;
      let end = info.size - 1;
      let status = 200;
      if (request.headers.range) {
        const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range);
        if (range?.[1]) {
          start = Number(range[1]);
          if (range[2]) end = Math.min(Number(range[2]), end);
        } else if (range?.[2]) {
          start = Math.max(0, info.size - Number(range[2]));
        }
        if (!range || (!range[1] && !range[2]) || start > end) {
          response.writeHead(416, { 'Content-Range': `bytes */${info.size}` }).end();
          return;
        }
        headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
        status = 206;
      }
      response.writeHead(status, { ...headers, 'Content-Length': Math.max(0, end - start + 1) });
      onResponse?.({ pathname, status, range: request.headers.range, contentRange: headers['Content-Range'] });
      if (request.method === 'HEAD' || info.size === 0) {
        response.end();
        return;
      }
      const stream = createReadStream(path, { start, end });
      stream.on('error', (error) => response.destroy(error));
      response.on('close', () => stream.destroy());
      stream.pipe(response);
    } catch (error) {
      response.writeHead(error instanceof URIError ? 400 : 404).end();
    }
  });
}

if (require.main === module) {
  const root = resolve(process.argv[2] ?? 'dist');
  stat(resolve(root, 'index.html')).then((info) => {
    if (!info.isFile()) throw new Error('index.html is missing');
    createStaticServer(root).listen(4175, '127.0.0.1', () => {
      process.stdout.write('CutCue Studio pilot is ready at http://127.0.0.1:4175/\n');
    });
  }).catch(() => {
    process.stderr.write(`CutCue Studio build not found in ${root}.\n`);
    process.exitCode = 1;
  });
}

module.exports = { createStaticServer };
