// A plain static file server with gzip, like a typical host. Usage: node tools/serve.ts <dir> <port>
// The same server the baseline of the current Storybook was measured with.
// As a typical host does, it answers an address it has no file for with the folder's `404.html`.
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

import compression from '@polka/compression';
import sirv from 'sirv';

const [dir, port] = process.argv.slice(2);
const gzip = compression({ level: 6, brotli: false });
const files = sirv(dir, { dev: false, etag: true, maxAge: 0 });
http
  .createServer((req, res) =>
    gzip(req, res, () =>
      files(req, res, () => {
        res.statusCode = 404;
        try {
          res.setHeader('content-type', 'text/html; charset=utf-8');
          res.end(readFileSync(path.join(dir, '404.html')));
        } catch {
          res.setHeader('content-type', 'text/plain');
          res.end('not found');
        }
      }),
    ),
  )
  .listen(Number(port), () => console.log(`serving ${dir} on http://localhost:${port}`));
