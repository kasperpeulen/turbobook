// The dev server half of the plugin: one middleware under the Storybook base path.
import type { ServerResponse } from 'node:http';
import sirv from 'sirv';
import type { ViteDevServer } from 'vite';

import type { Handler } from '../src/manager/server.tsx';
import type { ServerApi } from '../src/shared/server-api.ts';
import type { Heights } from './heights.ts';
import type { Link } from './link.ts';
import { createImportClosure } from './preload.ts';
import { componentsOf, type Route } from './routes.ts';
import { STORY, storyPage } from './story-page.ts';

type Options = {
  /** `/__storybook`, without a trailing slash. */
  base: string;
  api: ServerApi;
  heights: Heights;
  routes: () => Promise<Route[]>;
  /** The linked manager, and the folder the browser's files are in. */
  manager: Promise<Link<Handler>>;
  managerDir: string;
};

export function createDevMiddleware(server: ViteDevServer, { base, api, heights, routes, manager, managerDir }: Options) {
  // The link's files have a hash of their content in their name, so a browser never has to ask twice.
  const files = sirv(managerDir, { dev: true, setHeaders: (res) => res.setHeader('cache-control', 'public, max-age=31536000, immutable') });
  const storyImports = createImportClosure(server.environments.client);
  const listeners = new Set<ServerResponse>();

  /** Tells every open manager that something a loader reads has changed. */
  const broadcast = (event: 'invalidate' | 'reload') => {
    for (const response of listeners) response.write(`event: ${event}\ndata: {}\n\n`);
  };

  const assets = async (routeIds: string[]) => (await manager).assets(componentsOf(await routes(), routeIds));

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
      if (pathname.startsWith('/assets/')) {
        req.url = pathname;
        return files(req, res, () => send(res, 404, 'text/plain', 'Not found'));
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
        // The same list as for the manager: every module the story page will ask for, known up front,
        // so the browser fetches the user's unbundled modules in one go instead of one import at a time.
        let head = '';
        const scriptUrl = (importPath: string) => `/@id/__x00__${STORY}${importPath}`;
        const story = (await api.index()).entries.get(decodeURIComponent(preview[1]));
        if (story?.type === 'story') {
          // A story file that does not compile still gets its page: the page's own script then fails, and the page says so.
          const [, ...imports] = await storyImports(scriptUrl(story.importPath)).catch(() => []);
          head = imports.map((href) => `<link rel="modulepreload" href="${href}">`).join('\n');
        }
        const page = await storyPage(api, decodeURIComponent(preview[1]), scriptUrl, head);
        if (!page) return send(res, 404, 'text/plain', `There is no story "${preview[1]}".`);
        // The story page is the user's code, so the user's plugins add what they need: Fast Refresh, the HMR client.
        return send(res, 200, 'text/html; charset=utf-8', await server.transformIndexHtml(req.url, page));
      }
      const handler = await (await manager).server();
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
