// The server's side of the manager, as one function from a request to a response: the complete
// page for a URL. The dev server calls it for every page that is asked for; a static build calls
// it once per page. The API is not here: it runs in Node as the modules it is (`src/server/app.ts`),
// and a page render asks it through the function its host hands over.
import {
  createRequestHandler,
  renderRouterToString,
  RouterServer,
} from '@tanstack/react-router/ssr/server';

import { linkAddons } from './addon.ts';
import type { Assets, Page } from './context.tsx';
import { answerWith } from './read.ts';
import { createAppRouter, type Routes } from './router.tsx';

/** What is linked, from the user's machine: the manager entries of the core and the addons, and where the manager is served. */
type Linked = Routes & {
  /** Without a trailing slash. */
  basename: string;
};

/** What the plugin gives the manager's server. */
export type Host = {
  /** The API, in this process: the answer at a path from the root, `/api/story/example-button--primary.json`. */
  request: (path: string, init?: RequestInit) => Response | Promise<Response>;
  /** The files a page needs before it can run, from the latest link. */
  assets: () => Promise<Assets>;
  /** Dev: the server stays to say what changed. `at` is the place its change signal is at. */
  live: false | { epoch: string; at: () => number };
};

/** React's mark, in the HTML, for a part of a page it left to the browser to render. */
const LEFT_TO_THE_BROWSER = '<!--$!-->';

export const serve = ({ basename, components, ...linked }: Linked) => {
  // Two addons that want the same panel, page or tool: this throws, so the link that has them does not start a server.
  const { panels, pages } = linkAddons(linked);
  return (host: Host) => {
    // A page render asks the same API as the browser does, in this process: no request, and the same answers.
    answerWith(host.request);

    return {
      /** The paths of the panels and of the pages that have no parameter: a static build writes a page for each. */
      routes: {
        panels: panels.map((panel) => panel.name),
        pages: pages.map((page) => page.path).filter((path) => !path.includes('$')),
      },

      /** The complete document for a URL: every loader has run and the whole route tree is rendered. */
      async fetch(request: Request): Promise<Response> {
        const { pathname, search } = new URL(request.url);
        const page: Page = {
          basename,
          live: host.live && { epoch: host.live.epoch, at: host.live.at() },
          search,
          assets: await host.assets(),
        };
        const handler = createRequestHandler({
          request,
          createRouter: () => createAppRouter({ ...linked, components }, page).router,
        });
        return handler(async ({ router, responseHeaders }) => {
          // A static build chose this URL itself: a route with nothing to show stops it, with the reason.
          const failed =
            !host.live &&
            router.state.matches.find(
              (match) => match.status === 'error' || match.status === 'notFound',
            );
          if (failed)
            throw new Error(`${pathname} could not be rendered.`, { cause: failed.error });
          const response = await renderRouterToString({
            router,
            responseHeaders,
            children: <RouterServer router={router} />,
          });
          const html = await response.text();
          // A part that threw while it was rendered, or that waited for an answer no loader had asked
          // for, is not in the HTML: the browser renders it once the page has come to life. That is
          // a page whose first paint is not its last, so it is said here, and a build stops on it.
          if (html.includes(LEFT_TO_THE_BROWSER)) {
            const message = `${pathname} was not rendered completely on the server: a part of it threw, or read an answer that its route's loader had not asked for.`;
            if (!host.live)
              throw new Error(
                `${message} The dev server shows that page, with the error if there is one.`,
              );
            console.warn(`Turbobook: ${message}`);
          }
          return new Response(html, response);
        });
      },
    };
  };
};

export type Server = ReturnType<ReturnType<typeof serve>>;
