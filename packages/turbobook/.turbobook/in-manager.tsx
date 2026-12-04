// A manager for one story. A part of the manager reads three things from the world around it:
// where the router is, what the server answers, and what the story pages of the tab reported. A
// story says those three (`parameters: inManager({ … })`) and gets the real ones: a router of
// TanStack's on a history in memory, the manager's cache with the answers in it, and its store of
// reports. So a story renders the component itself, with its hooks, and nothing of it is stood in
// for. The routes are the fixture's: the one the story names, and no table of the manager's own,
// so what the manager's route table does (its redirects, its loaders in order) is not in a story.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  defaultStringifySearch,
  Outlet,
  RouterProvider,
  type AnyRouter,
} from '@tanstack/react-router';
import { createContext, use, type ReactNode } from 'react';

import type { Decorator, StoryContext } from '../../react/src/index.tsx';
import type { Brand, Loader, ManagerTool } from '../src/manager/addon.ts';
import { Failed, Missing } from '../src/manager/components/error-page.tsx';
import { TooltipProvider } from '../src/manager/components/ui/tooltip.tsx';
import type { Context, DocsComponents, Panel } from '../src/manager/context.tsx';
import { WIDE } from '../src/manager/layout.ts';
import { answerWith } from '../src/manager/read.ts';
import { listen, record } from '../src/manager/reports.ts';
import { panelSearch } from '../src/manager/router.tsx';
import type { Found, ProjectTools, ReportDef, TestRun } from '../src/shared/contracts.ts';

export type Manager = {
  /** Where the router is: a path of the manager, with its query. `/` when left out. */
  url?: string;
  /** The route that is open, as an addon's manifest writes a path: `story/$storyId`. It is what gives `useParams()` its names. */
  path?: string;
  /** What the route that is open shows inside the story, for a story with an `<Outlet />` in it: the shell, around a page. */
  page?: () => ReactNode;
  /** The loader of the route that is open, when the story is of a route: it asks for what the route reads, and a problem it meets is the route's to show. */
  loader?: Loader;
  /** What the server answers, by address: `'story/example-button--primary': { … }`. An address that is not here answers 404. */
  answers?: Record<string, unknown>;
  /** What the story pages of this tab reported: a fact once, a stream entry by entry. */
  reports?: { def: ReportDef<any>; storyId: string; value: unknown }[];
  /** The tabs of the addon panel. */
  panels?: Panel[];
  /** The tools of the core and the addons, from their manager entries. The project's own are an answer, `tools`. */
  tools?: ManagerTool[];
  /** A server stays around (dev): a place in the author's code opens in their editor. */
  live?: boolean;
  /** The modules of docs components the manager links, by name: what a docs page draws a `component` part with. */
  components?: DocsComponents;
  /** The project's brand, as its manager file gives it (`defineManager`). */
  brand?: Brand;
};

/**
 * A story's `parameters`, typed: `parameters: inManager({ url, path, answers })`. A story says its
 * manager whole. Parameters are merged key by key, all the way down, which suits settings and not
 * data: an answer of a story would keep the fields its meta's answer has. So this is not a plain
 * object, which a merge replaces.
 */
export const inManager = (manager: Manager): { manager: Manager } => ({
  manager: Object.assign(Object.create(null), manager),
});

/**
 * For a story that shows a story page in a frame: the accessibility check stays out of the frame.
 * It would ask of that page what is asked of a whole page (one `main`, a first heading), and what
 * is in it is a story of its own, which is checked there.
 */
export const NOT_IN_FRAMES = { a11y: { options: { iframes: false } } };

/**
 * Under 600 px the manager has another layout: the sidebar and the panel are drawers, and nothing
 * is resized. A story is shown as wide as its frame is, so a test of the wide layout asks first.
 */
export const isWide = () => matchMedia(WIDE).matches;

/** A URL of the manager with a query, as its router writes one: text as it is, anything else as JSON. */
export const at = (pathname: string, search: Record<string, unknown>) =>
  `${pathname}${defaultStringifySearch(search)}`;

/** What a story's play function finds in `loaded.manager`. */
export type Loaded = { router: AnyRouter; queryClient: QueryClient };

/** No tools of the project's own. A story of the toolbar answers with its own. */
const PROJECT_TOOLS: ProjectTools = { tools: [], initialGlobals: {}, problems: [] };
/** Nobody has asked for a run, and nothing was found. A story of the test widget answers with its own. */
const TESTS: TestRun = { total: 0, done: 0, running: false, watching: false };
const FOUND: Found = {};

const Shown = createContext<() => ReactNode>(() => null);
/** What the route shows inside the story: the story's own render, called here as the slot's content. */
const Slot = () => use(Shown)();

/** The base this Turbobook is served from: a frame in a story shows a story page of the same build. */
const basename = () =>
  location.pathname.slice(0, Math.max(0, location.pathname.indexOf('/preview/')));

/** Before the story is shown: its manager is made and has arrived at its URL, so the first render is the whole story. */
export async function loader({ parameters }: StoryContext): Promise<{ manager: Loaded }> {
  const {
    url = '/',
    path = '/',
    page: inside,
    loader,
    answers = {},
    panels = [],
    tools = [],
    live = false,
    components = {},
    brand,
  }: Manager = parameters.manager ?? {};
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  // The key of a read is its address.
  for (const [address, answer] of Object.entries({
    tools: PROJECT_TOOLS,
    tests: TESTS,
    found: FOUND,
    ...answers,
  }))
    queryClient.setQueryData(address.split('/'), answer);
  answerWith((address) =>
    Response.json({ message: `There is no answer at ${address.slice(1)}.` }, { status: 404 }),
  );

  const page: Context['page'] = {
    basename: basename(),
    live: live && { epoch: 'story', at: 0 },
    url,
    assets: { entry: '', modules: [], styles: [], fonts: [] },
  };
  const context: Context = { queryClient, panels, tools, page, components, brand };
  const root = createRootRouteWithContext<Context>()({
    component: () => (
      <TooltipProvider delay={400}>
        <Outlet />
      </TooltipProvider>
    ),
  });
  // The story is shown wherever its router goes: a link in it that is followed changes the URL, and the story is still there to say so.
  const routes = [...new Set([path, '/', '$'])].map((at) => {
    const route = createRoute({
      getParentRoute: () => root,
      path: at,
      // A story's page has the manager's rule for which panel is open, so its tabs say what they say there.
      ...(at === 'story/$storyId' && panelSearch(panels)),
      component: Slot,
      loader: async (args) => void (await loader?.(args)),
    });
    return inside && at === path
      ? route.addChildren([
          createRoute({ getParentRoute: () => route, path: '/', component: inside }),
        ])
      : route;
  });
  // As in the manager, a problem takes the place of the part that has it.
  const router = createRouter({
    routeTree: root.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [url] }),
    context,
    defaultErrorComponent: Failed,
    defaultNotFoundComponent: Missing,
  });
  await router.load();
  return { manager: { router, queryClient } };
}

/** The reports a story starts with. They are the tab's, so they go when the story does. */
export function beforeEach({ parameters }: StoryContext) {
  const { reports = [] }: Manager = parameters.manager ?? {};
  // A frame that shows the story joins, and never says anything: what is known is what is recorded here.
  const frames = [...new Set(reports.map((report) => report.storyId))].map((storyId) =>
    listen(new MessageChannel().port1, storyId, () => {}),
  );
  for (const { def, storyId, value } of reports) record(def, storyId, value);
  return () => frames.forEach((frame) => frame.leave());
}

export const decorator: Decorator = (Story, { loaded }) => {
  const { router, queryClient }: Loaded = loaded.manager;
  return (
    <Shown value={Story}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </Shown>
  );
};
