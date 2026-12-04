// The dev server half of the plugin: one middleware under the base path of Turbobook.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { getRequestListener } from '@hono/node-server';
import sirv from 'sirv';
import type { ViteDevServer } from 'vite';

import type { Server } from '../src/manager/server.tsx';
import { eventsUrl } from '../src/shared/contracts.ts';
import type { ServerApi } from '../src/shared/server-api.ts';
import type { Link } from './link.ts';
import type { Signal } from './signal.ts';
import { createStoryPages } from './story-page.ts';

type Options = {
  /** `/__turbobook`, without a trailing slash. */
  base: string;
  /** The server's data, for the modules of the story pages. */
  api: ServerApi;
  signal: Signal;
  /** The linked manager, and the folder the browser's files are in. */
  manager: Promise<Link<Server>>;
  managerDir: string;
  /** A run someone asks for: of these stories, or of all of them. */
  run: (ids?: string[], force?: boolean) => Promise<{ ran: number; failed: { id: string; message: string }[] } | null>;
  watch: (on?: boolean) => boolean;
};

export function createDevMiddleware(server: ViteDevServer, { base, api, signal, manager, managerDir, run, watch }: Options) {
  // The link's files have a hash of their content in their name, so a browser never has to ask twice.
  const files = sirv(managerDir, { dev: true, setHeaders: (res) => res.setHeader('cache-control', 'public, max-age=31536000, immutable') });
  const storyPages = createStoryPages(server, base, api);

  return async (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => {
    const url = new URL(req.url ?? '', `http://${req.headers.host ?? 'localhost'}`);
    if (url.pathname === base) return void res.writeHead(302, { location: `${base}/` }).end();
    if (!url.pathname.startsWith(`${base}/`)) return next();
    const pathname = url.pathname.slice(base.length);
    try {
      if (pathname.startsWith('/assets/')) {
        req.url = pathname;
        return files(req, res, () => void res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'));
      }
      if (url.pathname === eventsUrl(base)) return signal.connect(req, res);
      if (pathname.startsWith('/preview/')) return await storyPages(pathname, req, res, next);
      // The one write there is: ask for a run. The test widget, a command line and an agent ask the same way.
      if (pathname === '/api/runs' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const started = performance.now();
        const asked = body ? (JSON.parse(body) as { stories?: string[]; force?: boolean; watch?: boolean }) : {};
        if (asked.watch !== undefined) return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ watch: watch(asked.watch) }));
        const result = await run(asked.stories, asked.force);
        return void res.writeHead(result ? 200 : 503, { 'content-type': 'application/json' }).end(JSON.stringify({ ...result, ms: Math.round(performance.now() - started) }));
      }
      // Everything else is the manager's own: an answer of its API, or the page for a URL. Its
      // server is a function from a request to a response, from the latest link.
      const { fetch } = await (await manager).server();
      await getRequestListener(
        async (request) => {
          const response = await fetch(request);
          response.headers.set('cache-control', 'no-cache');
          return response;
        },
        // The global `Request` and `Response` of the user's dev server are theirs: nothing here replaces them.
        { overrideGlobalObjects: false, errorHandler: (error) => void next(error) },
      )(req, res);
    } catch (error) {
      next(error);
    }
  };
}
