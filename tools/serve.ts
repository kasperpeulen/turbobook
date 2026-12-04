// A plain static file server with gzip, like a typical host. Usage: node tools/serve.mjs <dir> <port>
// The same server the baseline of the current Storybook was measured with.
import http from 'node:http';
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
        res.end('not found');
      }),
    ),
  )
  .listen(Number(port), () => console.log(`serving ${dir} on http://localhost:${port}`));
