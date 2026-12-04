// The server's side of the manager, as one function from a request to a response: an answer of the
// API, or the complete page for a URL. The dev server calls it for every request; a static build
// calls it once per page, and writes every answer of the API as a file.
import fs from 'node:fs/promises';
import { createRequestHandler, renderRouterToString, RouterServer } from '@tanstack/react-router/ssr/server';
import { Hono } from 'hono';
import { defaultExtensionMap, toSSG } from 'hono/ssg';

import { core, type Env } from '../server/api.ts';
import type { ServerApi } from '../shared/server-api.ts';
import type { Assets, Page } from './context.tsx';
import { answerWith, shell } from './read.ts';
import { createAppRouter, type Routes } from './router.tsx';

/** What is linked, from the user's machine: the routes and the endpoints of the addons, and where the manager is served. */
type Linked = Routes & {
  /** The Hono app of every addon that has a server file. */
  apis: Hono<any, any, any>[];
  /** Without a trailing slash. */
  basename: string;
};

/** What the plugin gives the manager's server. */
export type Host = {
  /** Storybook's data, for the answer at one address of the API: `story/example-button--primary`. */
  sb: (path: string) => ServerApi;
  /** The files a page needs before it can run, from the latest link. */
  assets: () => Promise<Assets>;
  /** Dev: the server stays to say what changed. `at` is the place its change signal is at. */
  live: false | { epoch: string; at: () => number };
};

/** React's mark, in the HTML, for a part of a page it left to the browser to render. */
const LEFT_TO_THE_BROWSER = '<!--$!-->';

export const serve =
  ({ pages, panels, apis, basename }: Linked) =>
  (host: Host) => {
    // An address ends in `.json`, in dev and as a file. The routes do not say so.
    const api = new Hono<Env>({ getPath: (request) => new URL(request.url).pathname.replace(/\.json$/, '') })
      .use(async (c, next) => {
        c.set('sb', host.sb(c.req.path.slice('/api/'.length)));
        await next();
      })
      .onError((error, c) => c.json({ message: error.message }, 500))
      .notFound((c) => c.json({ message: `There is no answer at ${c.req.path}.` }, 404));
    // Every app is served under the same root, so two that answer at the same address would hide one another.
    const taken = new Map<string, unknown>();
    for (const app of [core, ...apis]) {
      for (const { method, path } of app.routes) {
        if (taken.has(`${method} ${path}`) && taken.get(`${method} ${path}`) !== app) throw new Error(`Two addons answer at "api${path}". An addon starts its paths with its own name.`);
        taken.set(`${method} ${path}`, app);
      }
      api.route('/api', app);
    }
    // A page render asks the same API, in this process: no request, and the same answers.
    answerWith((path, init) => api.request(path, init));

    /** A static build's answers do not change while it is made. The ones every page shares are asked for once, by its first page. */
    const kept = new Map<readonly string[], unknown>();

    /** The complete document for a URL: every loader has run and the whole route tree is rendered. */
    async function document(request: Request) {
      const { pathname, search } = new URL(request.url);
      const page: Page = { basename, live: host.live && { epoch: host.live.epoch, at: host.live.at() }, search, assets: await host.assets() };
      const { router, queryClient } = createAppRouter({ pages, panels }, page);
      for (const [key, answer] of kept) queryClient.setQueryData(key, answer);
      const handler = createRequestHandler({ request, createRouter: () => router });
      return handler(async ({ router, responseHeaders }) => {
        if (!host.live) for (const { queryKey } of shell) kept.set(queryKey, queryClient.getQueryData(queryKey));
        // A static build chose this URL itself: a route with nothing to show stops it, with the reason.
        const failed = !host.live && router.state.matches.find((match) => match.status === 'error' || match.status === 'notFound');
        if (failed) throw new Error(`${pathname} could not be rendered.`, { cause: failed.error });
        const response = await renderRouterToString({ router, responseHeaders, children: <RouterServer router={router} /> });
        const html = await response.text();
        // A part that threw while it was rendered, or that waited for an answer no loader had asked
        // for, is not in the HTML: the browser renders it once the page has come to life. That is
        // a page whose first paint is not its last, so it is said here, and a build stops on it.
        if (html.includes(LEFT_TO_THE_BROWSER)) {
          const message = `${pathname} was not rendered completely on the server: a part of it threw, or read an answer that its route's loader had not asked for.`;
          if (!host.live) throw new Error(`${message} The dev server shows that page, with the error if there is one.`);
          console.warn(`Storybook: ${message}`);
        }
        return new Response(html, response);
      });
    }

    return {
      async fetch(request: Request): Promise<Response> {
        const url = new URL(request.url);
        const pathname = url.pathname.slice(basename.length);
        return pathname.startsWith('/api/') ? api.fetch(new Request(new URL(pathname + url.search, url), request)) : document(request);
      },

      /** A static build: every `GET` of the API, for every id its route says there is, as a file under `<dir>/api`. Resolves to the files. */
      async freeze(dir: string) {
        const result = await toSSG(api, fs, { dir, concurrency: 16, extensionMap: { ...defaultExtensionMap, 'application/json': 'json' } });
        if (!result.success) throw result.error;
        return result.files;
      },
    };
  };

export type Server = ReturnType<ReturnType<typeof serve>>;
