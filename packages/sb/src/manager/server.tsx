import { prerender } from 'react-dom/static';
import { createStaticHandler, createStaticRouter, StaticRouterProvider, type RouteObject } from 'react-router';

import type { Live, ServerApi } from '../shared/server-api.ts';
import { errorBoundary } from './components/error-page.tsx';
import { PLACED } from './components/sidebar/tree.tsx';
import { ManagerContext, type Panel } from './context.tsx';
import { RESTORE } from './layout.ts';

/** What a page asks the browser for, as URLs. */
export type Assets = {
  /** The page's one script. */
  entry: string;
  /** Every other module the page's routes need, so the browser fetches them next to the entry. */
  modules: string[];
  /** The stylesheets and the fonts the first paint needs. */
  styles: string[];
  fonts: string[];
};

type Options = { routes: RouteObject[]; panels: Panel[]; basename: string };
type RenderOptions = {
  context: ServerApi;
  assets: (routeIds: string[]) => Promise<Assets>;
  /**
   * Set when a server stays around to push changes (dev): the epoch of its change signal, and the
   * keys this page is computed from once its loaders have run. A static build has no server.
   */
  live: false | Live;
};

const FAVICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="#FF4785"/><path fill="#fff" d="M13.6 9.6c0 .4 2.6.2 3-.1 0-2.6-1.4-4-4-4s-4.1 1.400-4.100 3.500c0 3.700 5 3.700 5 5.700 0 .6-.3.9-.9.9-.8 0-1.100-.4-1.100-1.800 0-.3-3-.4-3.100 0-.2 3.300 1.800 4.300 4.200 4.300 2.300 0 4.100-1.200 4.100-3.400 0-3.900-5-3.800-5-5.800 0-.8.600-.9.900-.9.400 0 1 .1 1 1.500z"/></svg>')}`;
const escapeAttribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

export function createHandler({ routes, panels, basename }: Options) {
  // The same error boundaries as in the browser, or the two would not agree on what was rendered.
  const withBoundaries = (list: RouteObject[], parent?: string): RouteObject[] =>
    list.map((route) => ({ ...route, ErrorBoundary: errorBoundary(parent), ...(route.children && { children: withBoundaries(route.children, route.id) }) }) as RouteObject);
  const handler = createStaticHandler(withBoundaries(routes), { basename });

  return {
    /** The complete document for a URL: every loader has run and the whole route tree is rendered. */
    async document(request: Request, { context, assets, live }: RenderOptions) {
      const result = await handler.query(request, { requestContext: context });
      if (result instanceof Response) return result;
      // An error is a page in dev, where someone is there to read it. A build chose this URL itself, and stops.
      const stop = (cause: unknown) => new Error(`${new URL(request.url).pathname} could not be rendered.`, { cause });
      if (!live && result.errors) throw stop(Object.values(result.errors)[0]);

      const { entry, modules, styles, fonts } = await assets(result.matches.map((match) => match.route.id));
      // `prerender` resolves when nothing is suspended any more: the markup is final before the first byte.
      const render = async () => {
        const { prelude } = await prerender(
          <ManagerContext value={{ panels, basename }}>
            <StaticRouterProvider router={createStaticRouter(handler.dataRoutes, result)} context={result} />
          </ManagerContext>,
        );
        return new Response(prelude as ReadableStream<Uint8Array>).text();
      };
      // A component that throws is its route's error, as it is in the browser. The route that threw is not
      // known, so the error moves up from the deepest one until the page renders.
      let app: string | undefined;
      for (let depth = result.matches.length; app === undefined; depth--) {
        try {
          app = await render();
        } catch (error) {
          if (!live) throw stop(error);
          if (depth === 0) throw error;
          result.errors = { [result.matches[depth - 1].route.id]: error };
          result.statusCode = 500;
        }
      }

      const head = [
        // Before the stylesheet, so the first paint already has the layout this browser remembers.
        `<script>${RESTORE}</script>`,
        // No paint before the sidebar tree is there and is scrolled to its selected row: a page that
        // arrives in pieces would show the tree at its top first. A browser that does not know this
        // link paints as it likes.
        `<link rel="expect" blocking="render" href="#${PLACED}">`,
        // A story page in a frame can report before this page's own script runs. Nothing it says is lost (`reports.ts`).
        `<script>__sbEarly=[];addEventListener('message',__sbEarly.hear=function(event){__sbEarly.push(event)})</script>`,
        `<link rel="icon" href="${FAVICON}">`,
        ...styles.map((href) => `<link rel="stylesheet" href="${escapeAttribute(href)}">`),
        ...fonts.map((href) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="${escapeAttribute(href)}">`),
        // The full sidebar is not in this page. It is fetched next to the scripts, not after them.
        `<link rel="preload" as="fetch" crossorigin href="${basename}/_data/root.json">`,
        ...modules.map((href) => `<link rel="modulepreload" href="${escapeAttribute(href)}">`),
      ];
      const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${head.join('\n')}
</head>
<body>
<div id="root">${app}</div>
<script>window.__sb=${JSON.stringify({ basename, live, search: new URL(request.url).search }).replace(/</g, '\\u003c')}</script>
<script type="module" src="${escapeAttribute(entry)}"></script>
</body>
</html>`;
      return new Response(html, { status: result.statusCode, headers: { 'content-type': 'text/html; charset=utf-8' } });
    },

    /**
     * One route's loader result, for navigations in the browser. A redirect or an error is part of
     * the answer, because a static build can only answer with a file.
     */
    async data(request: Request, routeId: string, context: ServerApi): Promise<{ status: number; body: unknown }> {
      try {
        const result = await handler.queryRoute(request, { routeId, requestContext: context });
        if (result instanceof Response) {
          const location = result.headers.get('location');
          if (location) return { status: 200, body: { $redirect: location.startsWith(basename) ? location.slice(basename.length) : location } };
          return { status: result.status, body: await result.json() };
        }
        // `data()` results arrive wrapped.
        const body = result && typeof result === 'object' && 'data' in result && 'type' in result ? result.data : result;
        return { status: 200, body: body ?? null };
      } catch (error) {
        if (error instanceof Response) {
          const location = error.headers.get('location');
          if (location) return { status: 200, body: { $redirect: location.startsWith(basename) ? location.slice(basename.length) : location } };
          // What a loader threw with `data()` arrives as JSON.
          const message = error.headers.get('content-type')?.includes('json') ? await error.json() : await error.text();
          return { status: 200, body: { $error: { status: error.status, message: String(message) } } };
        }
        if (error && typeof error === 'object' && 'status' in error) {
          const { status, data } = error as { status: number; data: unknown };
          return { status: 200, body: { $error: { status, message: String(data) } } };
        }
        // A loader that failed. The page that asked shows it where the route is, as a document would.
        return { status: 200, body: { $error: { status: 500, message: String((error as Error)?.message ?? error) } } };
      }
    },

    /** Route ids and pathnames matched by a URL, for the static build. */
    match(pathname: string) {
      return handler.match(pathname)?.map((match) => ({ id: match.route.id, pathname: match.pathname })) ?? null;
    },
  };
}

export type Handler = ReturnType<typeof createHandler>;
