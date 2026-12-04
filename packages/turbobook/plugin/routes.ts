// What is only known on the user's machine: which addons there are, and what each brings. This
// file reads their manifests and writes the two modules that tie the core to them: the browser's
// entry and the server's. Those two are what the link bundles (see `link.ts`).
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import type { Addon, Tool } from '../src/shared/contracts.ts';

/** A page or a panel: its path in the manager, and the module that is its route. */
type Route = { path: string; title?: string; file: string };
export type Addons = {
  /** Every page besides a story's, the core's own settings pages first. */
  pages: Route[];
  /** The panels under a story, in the order of their tabs. */
  panels: (Route & { title: string; fact?: string })[];
  /** The server files: each exports a Hono app. */
  servers: string[];
  tools: Tool[];
  /** The halves for the story page, each with its addon as the plugin's options name it. The project's preview file imports them. */
  previews: { addon: string; file: string }[];
};

const core = (file: string) => path.join(import.meta.dirname, '../src/manager', file);
/**
 * What is core is always there: a project lists nothing for it. Each is still made as an addon is
 * (a manifest, a server file, a module per panel or page), from inside this package, so the shape
 * an outside addon is given is the one Turbobook's own features are built on.
 */
const BUILT_IN = ['controls', 'actions', 'interactions', 'docs'].map((name) => [name, path.join(import.meta.dirname, '../src/addons', name, 'addon.ts')]);
const CORE_PAGES: Route[] = [
  { path: 'settings/about', file: core('routes/about.tsx') },
  { path: 'settings/shortcuts', file: core('routes/shortcuts.tsx') },
];

/** Where an addon's manifest really is. A package exports it as `<package>/addon`; a local addon is a path to it. */
export const addonFile = (root: string, addon: string) =>
  realpathSync(addon.startsWith('.') ? path.resolve(root, addon) : createRequire(path.join(root, 'package.json')).resolve(`${addon}/addon`));

export async function collectAddons(root: string, addons: string[]): Promise<Addons> {
  const found: Addons = { pages: [...CORE_PAGES], panels: [], servers: [], tools: [], previews: [] };
  for (const [addon, file] of [...BUILT_IN, ...addons.map((addon) => [addon, addonFile(root, addon)])]) {
    const { default: manifest } = (await import(pathToFileURL(file).href)) as { default: Addon };
    // A manifest names its modules by their path from itself, as an import in it would.
    const absolute = (specifier: string) => path.resolve(path.dirname(file), specifier);
    found.pages.push(...(manifest.pages ?? []).map(({ path, route }) => ({ path, file: absolute(route) })));
    found.panels.push(...(manifest.panels ?? []).map(({ path, title, route, fact }) => ({ path, title, fact, file: absolute(route) })));
    if (manifest.server) found.servers.push(absolute(manifest.server));
    found.tools.push(...(manifest.tools ?? []));
    if (manifest.preview) found.previews.push({ addon, file: absolute(manifest.preview) });
  }
  return found;
}

const js = JSON.stringify;

/**
 * The route table, for both entries: every route with its module. The modules are imported with
 * the rest and not when a page first needs them. A route's loader is in its module, so a module
 * that arrives late would be one request before the data it asks for, and all of them together
 * are a few kilobytes.
 */
const routes = ({ pages, panels }: Addons) => {
  const all = [...pages, ...panels];
  return {
    imports: all.map((route, i) => `import * as route${i} from ${js(route.file)};`).join('\n'),
    table: `{
  pages: [${pages.map((page, i) => `{ path: ${js(page.path)}, module: route${i} }`).join(', ')}],
  panels: [${panels.map((panel, i) => `{ path: ${js(panel.path)}, title: ${js(panel.title)}, fact: ${js(panel.fact)}, module: route${pages.length + i} }`).join(', ')}],
}`,
  };
};

/**
 * The modules of docs components the manager links, for both entries: today the project's manager
 * file, under the name a docs page knows it by (its path from the project's root, as `docsModules`
 * gives it). Its exports are what a docs page draws.
 */
const docsComponents = (manager?: { file: string; name: string }) => ({
  imports: manager ? `import * as docs0 from ${js(manager.file)};` : '',
  table: `{ ${manager ? `${js(manager.name)}: docs0` : ''} }`,
});

/** The browser's entry: the core, the user's manager file, and the route table. */
export function clientEntryModule(addons: Addons, manager?: { file: string; name: string }) {
  const { imports, table } = routes(addons);
  const docs = docsComponents(manager);
  return `import { start } from ${js(core('client.tsx'))};
${docs.imports}
${imports}
start({ ...${table}, components: ${docs.table} });
`;
}

/** The server's entry: the same route table and manager file, and the endpoints of the addons. */
export function serverEntryModule(addons: Addons, basename: string, manager?: { file: string; name: string }) {
  const { imports, table } = routes(addons);
  const docs = docsComponents(manager);
  return `import { serve } from ${js(core('server.tsx'))};
${docs.imports}
${imports}
${addons.servers.map((file, i) => `import api${i} from ${js(file)};`).join('\n')}
export default serve({ ...${table}, components: ${docs.table}, apis: [${addons.servers.map((_, i) => `api${i}`).join(', ')}], basename: ${js(basename)} });
`;
}
