// Routes are only known on the user's machine: the core's own, plus what each addon declares.
// This file turns them into the two modules that tie the core to them: the browser's entry and the
// server's. Those two are what the link bundles (see `link.ts`).
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import type { Tool } from '../src/shared/contracts.ts';
import type { AddonDefinition, RouteDefinition } from '../src/shared/server-api.ts';

export type Route = RouteDefinition & { pattern: string };

const core = (file: string) => path.join(import.meta.dirname, '../src/manager', file);
const CORE_ROUTES: RouteDefinition[] = [
  { id: 'root', path: '/', component: core('routes/root.tsx'), loader: core('routes/root.loader.ts') },
  { id: 'home', parent: 'root', index: true, loader: core('routes/home.loader.ts') },
  { id: 'story', parent: 'root', path: 'story/:storyId', component: core('routes/story.tsx'), loader: core('routes/story.loader.ts') },
  { id: 'story-index', parent: 'story', index: true, loader: core('routes/story-index.loader.ts') },
  { id: 'about', parent: 'root', path: 'settings/about', component: core('routes/about.tsx') },
  { id: 'shortcuts', parent: 'root', path: 'settings/shortcuts', component: core('routes/shortcuts.tsx') },
];

/** Where an addon's definition file really is. A package exports it as `<package>/addon`; a local addon is a path to it. */
export const addonFile = (root: string, addon: string) =>
  realpathSync(addon.startsWith('.') ? path.resolve(root, addon) : createRequire(path.join(root, 'package.json')).resolve(`${addon}/addon`));

const readAddon = async (root: string, addon: string) => {
  const file = addonFile(root, addon);
  return { file, definition: ((await import(pathToFileURL(file).href)) as { default: AddonDefinition }).default };
};

/** The tools the addons declare, in the order the addons are listed. */
export const collectTools = async (root: string, addons: string[]): Promise<Tool[]> =>
  (await Promise.all(addons.map((addon) => readAddon(root, addon)))).flatMap(({ definition }) => definition.tools ?? []);

export async function collectRoutes(root: string, addons: string[]): Promise<Route[]> {
  const routes = [...CORE_ROUTES];
  for (const addon of addons) {
    const { file, definition } = await readAddon(root, addon);
    // A route names its two modules by their path from the addon's definition file.
    const absolute = (specifier?: string) => specifier && path.resolve(path.dirname(file), specifier);
    routes.push(...(definition.routes ?? []).map((route) => ({ ...route, component: absolute(route.component), loader: absolute(route.loader) })));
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

/** The component modules of these routes: what a page that shows them imports lazily. */
export const componentsOf = (routes: Route[], ids: string[]) => routes.filter((route) => route.component && ids.includes(route.id)).map((route) => route.component!);

const js = JSON.stringify;

/**
 * The browser's entry: the core, the user's manager file, and the route table. A route's component
 * is a dynamic import, so the bundler gives every page and panel a chunk of its own. Loaders stay
 * on the server.
 */
export function clientEntryModule(routes: Route[], managerFile?: string) {
  const entries = routes.map(
    (route) => `{
  id: ${js(route.id)}, parent: ${js(route.parent)}, path: ${js(route.path)}, index: ${js(route.index)}, pattern: ${js(route.pattern)},
  title: ${js(route.title)}, hasLoader: ${Boolean(route.loader)}, hydrate: ${route.id === 'root'},
  ${route.component ? `load: () => import(${js(route.component)}),` : ''}
}`,
  );
  return `import { hydrate } from ${js(core('client.tsx'))};
${managerFile ? `import ${js(managerFile)};` : ''}
hydrate([${entries.join(',\n')}]);
`;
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
  return `import { createHandler } from ${js(core('server.tsx'))};
${routes
  .flatMap((route) => [
    route.component && `import ${name('C', route)} from ${js(route.component)};`,
    route.loader && `import { loader as ${name('L', route)} } from ${js(route.loader)};`,
  ])
  .filter(Boolean)
  .join('\n')}
export default createHandler({ routes: ${nested()}, panels: ${js(panelsOf(routes))}, basename: ${js(basename)} });`;
}
