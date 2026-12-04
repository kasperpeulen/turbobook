// Routes are only known on the user's machine: the core's own, plus what each addon declares.
// This file turns them into the virtual modules that link the prebuilt core with them.
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import type { AddonDefinition, RouteDefinition } from '../src/shared/server-api.ts';

export const VIRTUAL = 'virtual:sb/';
export type Route = RouteDefinition & { pattern: string };

const CORE_ROUTES: RouteDefinition[] = [
  { id: 'root', path: '/', component: 'sb/internal/routes/root', loader: 'sb/internal/routes/root.loader' },
  { id: 'home', parent: 'root', index: true, loader: 'sb/internal/routes/home.loader' },
  { id: 'story', parent: 'root', path: 'story/:storyId', component: 'sb/internal/routes/story', loader: 'sb/internal/routes/story.loader' },
  { id: 'story-index', parent: 'story', index: true, loader: 'sb/internal/routes/story-index.loader' },
  { id: 'about', parent: 'root', path: 'settings/about', component: 'sb/internal/routes/about' },
  { id: 'shortcuts', parent: 'root', path: 'settings/shortcuts', component: 'sb/internal/routes/shortcuts' },
];

export async function collectRoutes(root: string, addons: string[]): Promise<Route[]> {
  const require = createRequire(path.join(root, 'package.json'));
  const routes = [...CORE_ROUTES];
  for (const addon of addons) {
    const file = addon.startsWith('.') ? path.resolve(root, addon) : require.resolve(`${addon}/addon`);
    const { default: definition } = (await import(pathToFileURL(file).href)) as { default: AddonDefinition };
    const absolute = (specifier?: string) => (specifier?.startsWith('.') ? path.resolve(path.dirname(file), specifier) : specifier);
    routes.push(...definition.routes.map((route) => ({ ...route, component: absolute(route.component), loader: absolute(route.loader) })));
  }
  const byId = new Map(routes.map((route) => [route.id, route]));
  return routes.map((route) => {
    const segments: string[] = [];
    for (let current: RouteDefinition | undefined = route; current; current = byId.get(current.parent!)) segments.unshift(current.path ?? '');
    return { ...route, pattern: path.posix.join('/', ...segments) };
  });
}

export const panelsOf = (routes: Route[]) =>
  routes.filter((route) => route.parent === 'story' && route.title).map(({ id, path, title }) => ({ id, path: path!, title: title! }));

const js = JSON.stringify;

/** The route table of the browser: what exists, and how to load each component. Loaders stay on the server. */
export function clientRoutesModule(routes: Route[]) {
  const entries = routes.map(
    (route) => `{
  id: ${js(route.id)}, parent: ${js(route.parent)}, path: ${js(route.path)}, index: ${js(route.index)}, pattern: ${js(route.pattern)},
  title: ${js(route.title)}, hasLoader: ${Boolean(route.loader)}, hydrate: ${route.id === 'root'},
  ${route.component ? `load: () => import(${js(route.component)}),` : ''}
}`,
  );
  return `export const routes = [${entries.join(',\n')}];`;
}

/**
 * The document's one script. It imports the entry and the route modules of this URL statically,
 * so the browser learns about every module from one file instead of one import at a time.
 */
export function bootModule(routes: Route[], ids: string[]) {
  const matched = ids.map((id) => routes.find((route) => route.id === id)!).filter((route) => route.component);
  return `import { hydrate } from 'sb/internal/client';
import { routes } from '${VIRTUAL}routes';
${matched.map((route, i) => `import * as m${i} from ${js(route.component)};`).join('\n')}
hydrate({ routes, preloaded: { ${matched.map((route, i) => `${js(route.id)}: m${i}`).join(', ')} } });`;
}

/** The server's route table: components and loaders, as React Router route objects. */
export function serverEntryModule(routes: Route[], basename: string) {
  const name = (prefix: string, route: Route) => `${prefix}_${route.id.replace(/\W/g, '_')}`;
  const nested = (parent?: string): string =>
    `[${routes
      .filter((route) => route.parent === parent)
      .map(
        (route) => `{
  id: ${js(route.id)}, ${route.index ? 'index: true,' : `path: ${js(route.path)}, children: ${nested(route.id)},`}
  ${route.component ? `Component: ${name('C', route)},` : ''} ${route.loader ? `loader: ${name('L', route)},` : ''}
}`,
      )
      .join(',')}]`;
  return `import { createHandler } from 'sb/internal/server';
${routes
  .flatMap((route) => [
    route.component && `import ${name('C', route)} from ${js(route.component)};`,
    route.loader && `import { loader as ${name('L', route)} } from ${js(route.loader)};`,
  ])
  .filter(Boolean)
  .join('\n')}
export default createHandler({ routes: ${nested()}, panels: ${js(panelsOf(routes))}, basename: ${js(basename)} });`;
}
