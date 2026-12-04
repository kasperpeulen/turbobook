// The dev server half of the plugin: one middleware under the Storybook base path.
import { readFile } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import path from 'node:path';
import type { DevEnvironment, RunnableDevEnvironment, ViteDevServer } from 'vite';

import type { Handler } from '../src/manager/server.tsx';
import type { ServerApi } from '../src/shared/server-api.ts';
import type { Heights } from './heights.ts';
import { createModuleServer } from './modules.ts';
import { storyPage } from './story-page.ts';
import { VIRTUAL } from './routes.ts';

type Options = {
  /** `/__storybook`, without a trailing slash. */
  base: string;
  clientDist: string;
  api: ServerApi;
  heights: Heights;
  manager: DevEnvironment;
  serverEnvironment: RunnableDevEnvironment;
};

const TYPES: Record<string, string> = { '.css': 'text/css', '.woff2': 'font/woff2', '.mjs': 'text/javascript' };
export const CORE_ASSETS = { css: 'assets/style.css', fonts: ['assets/nunito-sans-regular.woff2', 'assets/nunito-sans-bold.woff2'] };

export function createDevMiddleware(server: ViteDevServer, { base, clientDist, api, heights, manager, serverEnvironment }: Options) {
  const modules = createModuleServer(manager, { prefix: `${base}/@m`, corePrefix: `${base}/@core`, clientDist });
  const listeners = new Set<ServerResponse>();

  /** Tells every open manager that something a loader reads has changed. */
  const broadcast = (event: 'invalidate' | 'reload') => {
    for (const response of listeners) response.write(`event: ${event}\ndata: {}\n\n`);
  };

  const getHandler = async () => (await serverEnvironment.runner.import(`${VIRTUAL}server`)).default as Handler;

  async function assets(routeIds: string[]) {
    const boot = `/@id/__x00__${VIRTUAL}boot/${routeIds.join('+')}`;
    const [script, ...preload] = await modules.closure(boot);
    return {
      css: `${base}/@core/${CORE_ASSETS.css}`,
      fonts: CORE_ASSETS.fonts.map((font) => `${base}/@core/${font}`),
      preload,
      bootstrap: `<script type="module" src="${script}"></script>`,
    };
  }

  const send = (res: ServerResponse, status: number, type: string, body: string | Buffer) => {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-cache' });
    res.end(body);
  };

  const middleware = async (req: any, res: ServerResponse, next: (error?: unknown) => void) => {
    const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
    if (url.pathname === base) return void res.writeHead(302, { location: `${base}/` }).end();
    if (!url.pathname.startsWith(`${base}/`)) return next();
    const pathname = url.pathname.slice(base.length);
    try {
      if (pathname.startsWith('/@m/')) {
        const module = await modules.load(pathname.slice(3) + url.search);
        if (!module) return send(res, 404, 'text/plain', 'Not found');
        if (module.etag && req.headers['if-none-match'] === module.etag) return void res.writeHead(304).end();
        res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-cache', ...(module.etag && { etag: module.etag }) });
        return void res.end(module.code);
      }
      if (pathname.startsWith('/@core/')) {
        const file = path.join(clientDist, pathname.slice('/@core/'.length));
        if (!file.startsWith(clientDist)) return send(res, 403, 'text/plain', 'Forbidden');
        return send(res, 200, TYPES[path.extname(file)] ?? 'application/octet-stream', await readFile(file));
      }
      if (pathname === '/_events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
        res.write('retry: 1000\n\n');
        listeners.add(res);
        req.on('close', () => listeners.delete(res));
        return;
      }
      if (pathname === '/_heights' && req.method === 'POST') {
        // A story frame of a docs page measured its story. The next page the server renders knows.
        let body = '';
        for await (const chunk of req) body += chunk;
        const { id, height } = JSON.parse(body);
        if (typeof id === 'string' && Number.isFinite(height)) heights.set(id, height);
        return void res.writeHead(204).end();
      }
      const preview = /^\/preview\/([^/]+)\/?$/.exec(pathname);
      if (preview) {
        const page = await storyPage(api, decodeURIComponent(preview[1]), (importPath) => `/@id/__x00__${VIRTUAL}story:${importPath}`);
        if (!page) return send(res, 404, 'text/plain', `There is no story "${preview[1]}".`);
        // The story page is the user's code, so the user's plugins add what they need: Fast Refresh, the HMR client.
        return send(res, 200, 'text/html; charset=utf-8', await server.transformIndexHtml(req.url, page));
      }
      const handler = await getHandler();
      const data = /^\/_data\/([^/]+)(\/.*)?\.json$/.exec(pathname);
      if (data) {
        const { status, body } = await handler.data(new Request(`${url.origin}${base}${data[2] ?? '/'}`), data[1], api);
        return send(res, status, 'application/json', JSON.stringify(body));
      }
      const response = await handler.document(new Request(url), { context: api, assets, live: true });
      res.statusCode = response.status;
      response.headers.forEach((value, key) => res.setHeader(key, value));
      res.setHeader('cache-control', 'no-cache');
      res.end(await response.text());
    } catch (error) {
      next(error);
    }
  };

  return { middleware, broadcast };
}
