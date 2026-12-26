// The manager's routes, on TanStack Router as a library. The server and the browser make the same
// router from the same route table, so a loader is ordinary code that runs on both sides: it asks
// the API for what its page shows, and TanStack Query keeps the answers.
import { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  notFound,
  Outlet,
  redirect,
  stripSearchParams,
  useNavigate,
  useLocation,
  useParams as useRouteParams,
  type AnyRoute,
  type ParsedLocation,
} from '@tanstack/react-router';
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query';
import { useEffect } from 'react';

import { isLeaf, type Row } from '../shared/tree.ts';
import {
  linkAddons,
  type Component,
  type Linked,
  type Loader,
  type ManagerConfig,
} from './addon.ts';
import { Failed, Missing } from './components/error-page.tsx';
import type { Context, DocsComponents, Page } from './context.tsx';
import { fetchedByTheBrowser, pathOf, sidebarRows } from './read.ts';
import * as root from './routes/root.tsx';
import * as story from './routes/story.tsx';
import type { Search } from './session.ts';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** A settings page goes back to the page it was opened from. */
    from?: string;
  }
}

/**
 * The parameters in the path of the page that is open: `storyId` on a story's page and in its
 * panel, and whatever a page names in its own path (`docs/$docsId`). The router knows the routes
 * of the addons only when it runs, so it cannot type them. Here they are what they are: text.
 */
export const useParams = (): Record<string, string> => useRouteParams({ strict: false });

/**
 * A parameter of the manager's query that a link brings for one part, which reads it as the page
 * arrives (the Accessibility panel's `?a11y=`, from its "Copy link"). The dev server renders the
 * page with it; a static page, which a file server cannot give its query, gets it once it has come
 * to life. Then it is taken out of the URL, so it does not travel on with the links to other
 * pages, as in Storybook. It is what the URL says now: the part keeps what it made of it.
 */
export function useLinkParameter(name: string): string | undefined {
  const raw = useLocation({ select: (location) => (location.search as Search)[name] });
  // The router reads a value that looks like a number as one: text is what a link said.
  const value = typeof raw === 'string' || typeof raw === 'number' ? String(raw) : undefined;
  const navigate = useNavigate();
  useEffect(() => {
    if (value !== undefined)
      void navigate({
        to: '.',
        search: (search: Search) =>
          Object.fromEntries(Object.entries(search).filter(([key]) => key !== name)),
        replace: true,
        resetScroll: false,
      });
  }, [value, name, navigate]);
  return value;
}

/** What a loader is handed: the parameters in its path, where the router is going, and the cache its answers go into. */
export type LoaderArgs = {
  params: Record<string, string>;
  location: ParsedLocation;
  context: Context;
  /** The page is not opened yet: the pointer is on a link to it. */
  preload?: boolean;
};

/**
 * What is only known on the user's machine: the manager entries of the core and the addons
 * (`addon.ts`), and the modules of docs components, by the name a docs page knows each by.
 */
export type Routes = Linked & { components: DocsComponents; project?: ManagerConfig };

/**
 * Which panel a story's page has open: what its query says, `?panel=<name>`. The first panel when
 * it says none, or names one there is not; and the first one is never written, so a story's path
 * alone is a URL of its page. The story route has this, and so does a story's test of the manager.
 */
export const panelSearch = (panels: { name: string }[]) => {
  const first = panels[0]?.name;
  return {
    validateSearch: ({ panel }: Search): PanelSearch => ({
      panel: panels.find(({ name }) => name === panel)?.name ?? first,
    }),
    search: { middlewares: [stripSearchParams<PanelSearch>({ panel: first })] },
  };
};
type PanelSearch = { panel?: string };

/** The manager path of a page. Which panel is open is not part of it: that is the story page's query. */
export const pathTo = ([id, , type]: Row) => `/${type === 'd' ? 'docs' : 'story'}/${id}`;

export function createAppRouter({ components, project, ...linked }: Routes, page: Page) {
  const { panels, pages, tools } = linkAddons(linked);
  // An answer is kept until the server says it changed. A static build has no server, so it never does.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });

  // The document is the root's shell, and not its component: when the root itself has nothing to
  // show (the first list of stories could not be read), its problem is still a page that has its
  // stylesheet and its script, and that hears when the problem is gone.
  const rootRoute = createRootRouteWithContext<Context>()({
    loader: root.loader,
    component: root.default,
    shellComponent: root.Document,
  });
  // A page or a panel: its component, and its loader, which makes sure the answers the component
  // reads are there before anything is shown. What a loader returns is not kept: its answers are
  // in the cache, and one copy of them is in the page.
  const route =
    (parent: AnyRoute) =>
    ({ path, component, loader }: { path: string; component: Component; loader?: Loader }) =>
      createRoute({
        getParentRoute: () => parent,
        path,
        loader: async (args) => void (await loader?.(args)),
        component,
      });

  /**
   * Every page, under the root: it has no path of its own. The router hydrates what is under the
   * root after the shell, at a lower priority, and this route's effect runs when that part has
   * come to life (`arrived`). A browser that moves the page to another URL before then hydrates
   * that part for the other URL, and React keeps the attributes the HTML had.
   */
  const arrival = Promise.withResolvers<void>();
  const pageRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: 'page',
    component: function Page() {
      useEffect(() => arrival.resolve(), []);
      return <Outlet />;
    },
  });

  /** Turbobook's front page is its first page. */
  const home = createRoute({
    getParentRoute: () => pageRoute,
    path: '/',
    loader: async ({ context }) => {
      const first = (await context.queryClient.query(sidebarRows)).find(isLeaf);
      if (!first) throw notFound({ data: 'No stories found.' });
      throw redirect({ to: pathTo(first), search: true });
    },
  });
  const storyRoute = createRoute({
    getParentRoute: () => pageRoute,
    path: 'story/$storyId',
    ...panelSearch(panels),
    loader: async (args) => void (await story.loader(args)),
    component: story.default,
  });
  /**
   * The panel under a story is one route, whichever panel is open. So a panel has what a route
   * has: its loader runs before it is shown, on the server and in the browser, and its problem
   * takes its own place and leaves the story where it is. Which panel it is, is all this route
   * reads of the query (`loaderDeps`), so a change of args or globals asks for nothing again.
   */
  const open = (name: string | undefined) => panels.find((panel) => panel.name === name)!;
  const panelRoute = createRoute({
    getParentRoute: () => storyRoute,
    path: '/',
    loaderDeps: ({ search }) => ({ panel: search.panel }),
    loader: async (args) => void (await open(args.deps.panel).loader?.(args)),
    component: function OpenPanel() {
      const Panel = open(panelRoute.useLoaderDeps().panel).component;
      return <Panel />;
    },
  });

  const routeTree = rootRoute.addChildren([
    pageRoute.addChildren([
      home,
      storyRoute.addChildren(panels.length > 0 ? [panelRoute] : []),
      ...pages.map(route(pageRoute)),
    ]),
  ]);
  const router = createRouter({
    routeTree,
    basepath: page.basename,
    context: {
      queryClient,
      panels: panels.map(({ name, title, fact, badge }) => ({
        name,
        title,
        fact: fact?.kind,
        badge,
      })),
      tools,
      page,
      components,
      brand: project?.brand,
    },
    // The answers of a link are asked for when the pointer is on it, so a click finds them there.
    // Every time: the cache decides what is fetched, not the router.
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    // Every route has both, so a problem takes the place of the part that has it.
    defaultErrorComponent: Failed,
    defaultNotFoundComponent: Missing,
    // An address no route has is the root's to show, in the shell: as a static build's `404.html`
    // shows it. Not a route that matches the start of it (`/story/<id>/controls`, an old address).
    notFoundMode: 'root',
  });
  // The answers of a page render travel inside the page, and the browser's cache starts with them:
  // all but the two a static page draws in its HTML and does not carry (`fetchedByTheBrowser`).
  const fetched = new Set(fetchedByTheBrowser(page).map(({ queryKey }) => pathOf(queryKey)));
  setupRouterSsrQueryIntegration({
    router,
    queryClient,
    dehydrateOptions: { shouldDehydrateQuery: (query) => !fetched.has(pathOf(query.queryKey)) },
  });
  /**
   * The page the server made has come to life: the shell, and the page under the root when there
   * is one. An address no route has shows its problem in the shell, which comes to life first.
   */
  const arrived = () =>
    router.state.matches.some(
      (match) => match.routeId === pageRoute.id && match.status === 'success',
    )
      ? arrival.promise
      : Promise.resolve();
  return { router, queryClient, arrived };
}
