// The dev server half of the plugin: one middleware under the Storybook base path.
import type { ServerResponse } from 'node:http';
import sirv from 'sirv';
import type { ViteDevServer } from 'vite';

import type { Handler } from '../src/manager/server.tsx';
import { eventsUrl } from '../src/shared/contracts.ts';
import { LIVE_HEADER, type Live } from '../src/shared/server-api.ts';
import type { Link } from './link.ts';
import { componentsOf, type Route } from './routes.ts';
import type { createServerApi } from './server-api.ts';
import type { Signal } from './signal.ts';
import { createStoryPages } from './story-page.ts';

type Options = {
  /** `/__storybook`, without a trailing slash. */
  base: string;
  state: ReturnType<typeof createServerApi>;
  signal: Signal;
  routes: () => Promise<Route[]>;
  /** The linked manager, and the folder the browser's files are in. */
  manager: Promise<Link<Handler>>;
  managerDir: string;
};

export function createDevMiddleware(server: ViteDevServer, { base, state, signal, routes, manager, managerDir }: Options) {
  const { api } = state;
  // The link's files have a hash of their content in their name, so a browser never has to ask twice.
  const files = sirv(managerDir, { dev: true, setHeaders: (res) => res.setHeader('cache-control', 'public, max-age=31536000, immutable') });
  const storyPages = createStoryPages(server, base, api);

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
      if (url.pathname === eventsUrl(base)) return signal.connect(req, res);
      if (pathname.startsWith('/preview/')) return await storyPages(pathname, req, res, next);
      const handler = await (await manager).server();
      // An answer says which keys of the change signal it was computed from, and at which versions.
      // A manager asks again when a signal overtakes one of them, and for nothing else.
      const data = /^\/_data\/([^/]+)(\/.*)?\.json$/.exec(pathname);
      if (data) {
        const tracked = state.track();
        const { status, body } = await handler.data(new Request(`${url.origin}${base}${data[2] ?? '/'}`), data[1], tracked.api);
        res.setHeader(LIVE_HEADER, encodeURIComponent(JSON.stringify({ epoch: signal.epoch, keys: tracked.keys } satisfies Live)));
        return send(res, status, 'application/json', JSON.stringify(body));
      }
      // The page is also made of the manager's own files, so it hears when those are linked again.
      const tracked = state.track('link');
      const response = await handler.document(new Request(url), { context: tracked.api, assets, live: { epoch: signal.epoch, keys: tracked.keys } });
      res.statusCode = response.status;
      response.headers.forEach((value, key) => res.setHeader(key, value));
      res.setHeader('cache-control', 'no-cache');
      res.end(await response.text());
    } catch (error) {
      next(error);
    }
  };

  return middleware;
}
