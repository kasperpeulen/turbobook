import { useEffect, type ComponentType } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { createBrowserRouter, data, generatePath, matchRoutes, redirect, type LoaderFunction, type LoaderFunctionArgs, type RouteObject } from 'react-router';
import { RouterProvider } from 'react-router/dom';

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
    __sb: { basename: string; live: boolean; search: string };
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
   * build time. Answers are kept until the server says something changed, so a loader can run
   * again (after an edit to a control, after a message from the story) without a request.
   */
  const answers = new Map<string, Promise<unknown>>();
  const dataUrl = (route: ClientRoute, params: LoaderFunctionArgs['params']) => {
    const pathname = generatePath(route.pattern, params);
    return `${basename}/_data/${route.id}${pathname === '/' ? '' : pathname}.json`;
  };
  const serverData = (url: string) => {
    let answer = answers.get(url);
    if (!answer) {
      answer = fetch(url).then(async (response) => {
        if (!response.ok) throw data(await response.text(), { status: response.status });
        return response.json();
      });
      answers.set(url, answer);
      answer.catch(() => answers.delete(url));
    }
    return answer.then((body: any) => {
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
    if (route.hasLoader && !route.hydrate && match.route.id! in rendered) answers.set(dataUrl(route, match.params), Promise.resolve(rendered[match.route.id!]));
  }
  const router = createBrowserRouter(routeObjects, { basename });

  onPreviewChange(() => router.revalidate());

  function Hydrated() {
    useEffect(() => {
      if (location.pathname + location.search + location.hash !== actual) router.navigate(actual.slice(basename.length), { replace: true });
      if (!live) return;
      // The server changed something a loader reads: forget the answers and ask again.
      const events = new EventSource(`${basename}/_events`);
      events.addEventListener('invalidate', () => {
        answers.clear();
        router.revalidate();
      });
      events.addEventListener('reload', () => location.reload());
      // A second `open` is a new connection: the server went away and came back, with what may be another manager.
      let opened = false;
      events.addEventListener('open', () => {
        if (opened) location.reload();
        opened = true;
      });
      return () => events.close();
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
