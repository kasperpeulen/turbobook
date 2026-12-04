import { useEffect, type ComponentType } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { createBrowserRouter, data, generatePath, matchRoutes, redirect, type LoaderFunction, type LoaderFunctionArgs, type RouteObject } from 'react-router';
import { RouterProvider } from 'react-router/dom';

import { eventsUrl, type ChangeSignal } from '../shared/contracts.ts';
import { LIVE_HEADER, type Keys, type Live } from '../shared/server-api.ts';
import { ManagerContext } from './context.tsx';
import { errorBoundary } from './components/error-page.tsx';
import { onPreviewChange } from './preview-store.ts';

export type ClientLoaderArgs = Pick<LoaderFunctionArgs, 'params' | 'request'> & { serverLoader: <T = unknown>() => Promise<T> };
export type RouteModule = { default?: ComponentType; clientLoader?: (args: ClientLoaderArgs) => unknown };

export type ClientRoute = {
  id: string;
  parent?: string;
  path?: string;
  index?: boolean;
  /** Full path pattern from the root, e.g. `/story/:storyId/controls`. */
  pattern: string;
  title?: string;
  /** The route has a server data function. */
  hasLoader: boolean;
  /** The page carries only part of this route's data, so the rest is loaded right after hydration. */
  hydrate?: boolean;
  load?: () => Promise<RouteModule>;
};

declare global {
  interface Window {
    __sb: { basename: string; live: false | Live; search: string };
    __staticRouterHydrationData?: { loaderData?: Record<string, unknown> };
  }
}

export async function hydrate(routes: ClientRoute[]) {
  const { basename, live, search } = window.__sb;

  // The server rendered the routes of this URL, so their modules have to be here before hydration.
  // The page preloads their files next to this one: these imports wait for no request of their own.
  const skeleton = (parent?: string): RouteObject[] =>
    routes.filter((route) => route.parent === parent).map((route) => ({ id: route.id, path: route.path, index: route.index, ...(!route.index && { children: skeleton(route.id) }) }) as RouteObject);
  const byId = new Map(routes.map((route) => [route.id, route]));
  const preloaded: Record<string, RouteModule> = {};
  await Promise.all(
    (matchRoutes(skeleton(), location, basename) ?? []).map(async ({ route }) => {
      const module = await byId.get(route.id!)!.load?.();
      if (module) preloaded[route.id!] = module;
    }),
  );

  /**
   * The client half of a server data function: one GET per route to a URL that is a plain file
   * path. The dev server answers it by running the loader, a static build with a file written at
   * build time. An answer is kept until the server says that something it was computed from has
   * changed (its `keys`), so a loader can run again (after an edit to a control, after a message
   * from the story) without a request.
   */
  const answers = new Map<string, { data: Promise<unknown>; keys?: Keys }>();
  /** The newest version the change signal gave for each key. */
  const signalled = new Map<string, number>();
  const overtaken = (keys: Keys = {}) => Object.entries(keys).some(([key, version]) => (version ?? 0) < (signalled.get(key) ?? 0));
  /** Asks again for what is on screen. A save can overtake many answers at once; they are asked for together. */
  let asking = false;
  const askAgain = () => {
    if (asking) return;
    asking = true;
    setTimeout(() => {
      asking = false;
      router.revalidate();
    });
  };
  const dataUrl = (route: ClientRoute, params: LoaderFunctionArgs['params']) => {
    const pathname = generatePath(route.pattern, params);
    return `${basename}/_data/${route.id}${pathname === '/' ? '' : pathname}.json`;
  };
  const serverData = (url: string) => {
    let answer = answers.get(url);
    if (!answer) {
      const asked: { data: Promise<unknown>; keys?: Keys } = {
        data: fetch(url).then(async (response) => {
          if (!response.ok) throw data(await response.text(), { status: response.status });
          const from: Partial<Live> = JSON.parse(decodeURIComponent(response.headers.get(LIVE_HEADER) ?? '%7B%7D'));
          // An answer of another server than the one that made this page: everything is asked for again.
          if (live && from.epoch !== live.epoch) return void location.reload();
          asked.keys = from.keys;
          // A signal that came in while this was on its way may be newer than it.
          if (overtaken(asked.keys) && answers.get(url) === asked) {
            answers.delete(url);
            askAgain();
          }
          return response.json();
        }),
      };
      answers.set(url, (answer = asked));
      asked.data.catch(() => answers.get(url) === asked && answers.delete(url));
    }
    return answer.data.then((body: any) => {
      if (body?.$redirect) throw redirect(body.$redirect);
      if (body?.$error) throw data(body.$error.message, { status: body.$error.status });
      return body;
    });
  };

  const toRouteObjects = (parent?: string): RouteObject[] =>
    routes
      .filter((route) => route.parent === parent)
      .map((route) => {
        const module = preloaded[route.id];
        const loader: LoaderFunction = async ({ params, request }) => {
          const answer = serverData(dataUrl(route, params));
          answer.catch(() => {});
          const { clientLoader } = module ?? (await route.load?.()) ?? {};
          return clientLoader ? clientLoader({ params, request, serverLoader: () => answer as Promise<any> }) : answer;
        };
        loader.hydrate = route.hydrate || Boolean(module?.clientLoader);
        return {
          id: route.id,
          path: route.path,
          index: route.index,
          loader: route.hasLoader ? loader : undefined,
          ...(module ? { Component: module.default } : route.load && { lazy: { Component: async () => (await route.load!()).default } }),
          ErrorBoundary: errorBoundary(parent),
          ...(!route.index && { children: toRouteObjects(route.id) }),
        } as RouteObject;
      });

  // A static file is the same for every query string. Hydrate at the URL the server rendered, then move to the real one.
  const actual = location.pathname + location.search + location.hash;
  if (location.search !== search) history.replaceState(history.state, '', location.pathname + search + location.hash);

  // The page already holds these answers. They are in place before the router runs its first loader.
  const routeObjects = toRouteObjects();
  const rendered = window.__staticRouterHydrationData?.loaderData ?? {};
  for (const match of matchRoutes(routeObjects, location, basename) ?? []) {
    const route = byId.get(match.route.id!)!;
    // The page says which keys it was computed from as a whole. Each of its answers is kept under all of them.
    if (route.hasLoader && !route.hydrate && match.route.id! in rendered) answers.set(dataUrl(route, match.params), { data: Promise.resolve(rendered[match.route.id!]), keys: live ? live.keys : undefined });
  }
  const router = createBrowserRouter(routeObjects, { basename });

  onPreviewChange(() => router.revalidate());

  function Hydrated() {
    useEffect(() => {
      if (location.pathname + location.search + location.hash !== actual) router.navigate(actual.slice(basename.length), { replace: true });
      if (!live) return;
      // The change signal. An answer that a signal overtakes is forgotten, and the routes on screen
      // ask again. After a dropped connection the browser connects again by itself and the server
      // sends what was missed.
      let events: EventSource;
      let again: ReturnType<typeof setTimeout>;
      const listen = () => {
        events = new EventSource(eventsUrl(basename));
        events.onmessage = heard;
        // After an answer that is no event stream (a proxy's error page while the server restarts)
        // the browser gives up. Then this asks again.
        events.onerror = () => events.readyState === EventSource.CLOSED && (again = setTimeout(listen, 1000));
      };
      const heard = (event: MessageEvent<string>) => {
        const { epoch, key, version } = JSON.parse(event.data) as ChangeSignal;
        // Another server than the one that made this page, or the manager's own files were linked
        // again: everything is asked for again, the page's scripts included.
        if (epoch !== live.epoch || (key === 'link' && version > (live.keys.link ?? 0))) return location.reload();
        signalled.set(key, version);
        for (const [url, answer] of answers) {
          if (!overtaken(answer.keys)) continue;
          answers.delete(url);
          askAgain();
        }
      };
      listen();
      return () => {
        clearTimeout(again);
        events.close();
      };
    }, []);
    return null;
  }

  const recoverable: string[] = [];
  Object.assign(window, { __sbRouter: router, __sbRecoverable: recoverable });
  hydrateRoot(
    document.getElementById('root')!,
    <ManagerContext value={{ panels: routes.filter((route) => route.parent === 'story' && route.title).map((route) => ({ id: route.id, path: route.path!, title: route.title! })), basename }}>
      <RouterProvider router={router} />
      <Hydrated />
    </ManagerContext>,
    { onRecoverableError: (error) => recoverable.push(String(error)) },
  );
}
