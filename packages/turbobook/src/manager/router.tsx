// The manager's routes, on TanStack Router as a library. The server and the browser make the same
// router from the same route table, so a loader is ordinary code that runs on both sides: it asks
// the API for what its page shows, and TanStack Query keeps the answers.
import { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, createRoute, createRouter, notFound, redirect, useParams as useRouteParams, type AnyRoute, type ParsedLocation } from '@tanstack/react-router';
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query';
import type { ReactNode } from 'react';

import { isLeaf, type Row } from '../shared/tree.ts';
import { Failed, Missing } from './components/error-page.tsx';
import type { Context, DocsComponents, Page, Panel } from './context.tsx';
import { sidebarRows } from './read.ts';
import * as root from './routes/root.tsx';
import * as story from './routes/story.tsx';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** A settings page goes back to the page it was opened from. */
    from?: string;
  }
}

/**
 * The parameters in the path of the page that is open: `storyId` on a story's page and in its
 * panels, and whatever a page names in its own path (`docs/$docsId`). The router knows the routes
 * of the addons only when it runs, so it cannot type them. Here they are what they are: text.
 */
export const useParams = (): Record<string, string> => useRouteParams({ strict: false });

/** What a loader is handed: the parameters in its path, where the router is going, and the cache its answers go into. */
export type LoaderArgs = { params: Record<string, string>; location: ParsedLocation; context: Context };

/**
 * A route as a module: a page or a panel, of the core or of an addon. Its default export is the
 * component. Its loader makes sure the answers the component reads are there, before anything is
 * shown, on the server as in the browser. What a loader returns is not kept: a component reads the
 * same answers from the cache, with the same words (`useSuspenseQuery(read(…))`).
 */
export type RouteModule = { default: () => ReactNode; loader?: (args: LoaderArgs) => unknown };

/** The routes that are only known on the user's machine: every page besides a story's, and the panels under a story. */
export type Routes = {
  pages: { path: string; module: RouteModule }[];
  panels: (Panel & { module: RouteModule })[];
  /** The modules of docs components the manager links, by the name a docs page knows each by. */
  components: DocsComponents;
};

/** The manager path of a page: a story opens with a panel, a docs page on its own. */
export const pathTo = ([id, , type]: Row, panel: string | undefined) => (type === 'd' ? `/docs/${id}` : `/story/${id}${panel ? `/${panel}` : ''}`);

export function createAppRouter({ pages, panels, components }: Routes, page: Page) {
  // An answer is kept until the server says it changed. A static build has no server, so it never does.
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });

  // The document is the root's shell, and not its component: when the root itself has nothing to
  // show (the first list of stories could not be read), its problem is still a page that has its
  // stylesheet and its script, and that hears when the problem is gone.
  const rootRoute = createRootRouteWithContext<Context>()({ loader: root.loader, component: root.default, shellComponent: root.Document });
  // What a loader of a page or a panel returns is not kept: its answers are in the cache, and one copy of them is in the page.
  const route = (parent: AnyRoute) => ({ path, module }: Routes['pages'][number]) =>
    createRoute({ getParentRoute: () => parent, path, loader: async (args) => void (await module.loader?.(args)), component: module.default });

  /** Turbobook's front page is its first page. */
  const home = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    loader: async ({ context }) => {
      const first = (await context.queryClient.fetchQuery(sidebarRows)).find(isLeaf);
      if (!first) throw notFound({ data: 'No stories found.' });
      throw redirect({ to: pathTo(first, panels[0]?.path), search: true });
    },
  });
  const storyRoute = createRoute({ getParentRoute: () => rootRoute, path: 'story/$storyId', loader: async (args) => void (await story.loader(args)), component: story.default });
  /** A story without a panel in its URL opens the first panel, with the args and globals the URL has. */
  const firstPanel = createRoute({
    getParentRoute: () => storyRoute,
    path: '/',
    loader: ({ params }) => {
      throw redirect({ to: `/story/$storyId/${panels[0].path}`, params, search: true });
    },
  });

  const routeTree = rootRoute.addChildren([home, storyRoute.addChildren([...(panels.length > 0 ? [firstPanel] : []), ...panels.map(route(storyRoute))]), ...pages.map(route(rootRoute))]);
  const router = createRouter({
    routeTree,
    basepath: page.basename,
    context: { queryClient, panels: panels.map(({ path, title, fact }) => ({ path, title, fact })), page, components },
    // The answers of a link are asked for when the pointer is on it, so a click finds them there.
    // Every time: the cache decides what is fetched, not the router.
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    // Every route has both, so a problem takes the place of the part that has it.
    defaultErrorComponent: Failed,
    defaultNotFoundComponent: Missing,
  });
  // The answers of a page render travel inside the page, and the browser's cache starts with them.
  setupRouterSsrQueryIntegration({ router, queryClient });
  return { router, queryClient };
}
