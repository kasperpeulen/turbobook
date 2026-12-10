// What is only known on the user's machine: which addons there are. This file takes their Node
// halves as `vite.config.ts` gives them, checks them, and writes the two modules that tie the
// manager to their manager entries: the browser's entry and the server render's. Those two are what
// the link bundles (`link.ts`). The panels, pages and tools are in the entries, and are checked
// where the linked graph is loaded (`linkAddons`). The endpoints are apps already: `vite.config.ts`
// imported them, and they run in Node as it does (`src/server/app.ts`).
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Hono } from 'hono';

import { CORE_ADDRESSES } from '../src/server/app.ts';
import type { Addon, ModuleUrl } from '../src/shared/contracts.ts';

/** A module of an addon: the name of the addon and the file. */
export type Half = { addon: string; file: string };
export type Addons = {
  /** The names of the addons, the core's first. A report and an address start with one of these. */
  names: string[];
  /** The manager entries, in the order of the addons: the order of the tabs and the tools. */
  managers: Half[];
  /** The endpoints, each an app with the name of its addon. They run in Node, and are no part of the link. */
  apis: { name: string; app: Hono<any, any, any> }[];
  /** The folders of the manager entries: their source uses the manager's Tailwind classes. */
  sources: string[];
};

/** The manager entry as a file, from the address its declaration gives. It has to be there now. */
function managerFileOf(addon: string, address: ModuleUrl) {
  if (!(address instanceof URL) || address.protocol !== 'file:') {
    throw new Error(
      `The addon "${addon}" names its manager entry as ${JSON.stringify(String(address))}. Give the address the file that declares it has: \`new URL('./manager.tsx', import.meta.url)\`.`,
    );
  }
  const file = fileURLToPath(address);
  if (!existsSync(file))
    throw new Error(
      `The addon "${addon}" names its manager entry ${file}, and there is no such file.`,
    );
  return file;
}

/**
 * Every addon, as one: the core's own declarations and the built-in features first, then the
 * project's. Two addons with the same name stop here, before the server starts or the build begins,
 * and so does a name that is no first part of an address, or one the core answers at.
 */
export function collectAddons(addons: Addon[]): Addons {
  const found: Addons = { names: [], managers: [], apis: [], sources: [] };
  for (const addon of addons) {
    const { name } = addon ?? {};
    if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(name)) {
      throw new Error(
        `An addon is named ${JSON.stringify(name)}. A name is lower case letters, digits and dashes: it is the first part of the addon's addresses and reports. (Is a function listed in \`addons\` that was not called?)`,
      );
    }
    if (found.names.includes(name))
      throw new Error(
        `Two addons are named "${name}". A name is unique: an addon's reports ("${name}/…") and its addresses ("api/${name}/…") start with it.`,
      );
    if (found.names.length > 0 && CORE_ADDRESSES.has(name))
      throw new Error(
        `An addon is named "${name}", and the core answers at "api/${name}/…". An addon's addresses start with its name, so it needs another one.`,
      );
    found.names.push(name);
    if (addon.manager) {
      const file = managerFileOf(name, addon.manager);
      found.managers.push({ addon: name, file });
      if (!found.sources.includes(path.dirname(file))) found.sources.push(path.dirname(file));
    }
    if (addon.api) {
      const app = addon.api;
      if (typeof app.request !== 'function' || !Array.isArray(app.routes))
        throw new Error(
          `The addon "${name}" gives as its api something that is not an app. Give it the app itself, made with \`createApi()\` of "turbobook/server": \`import api from './api.ts'\`.`,
        );
      found.apis.push({ name, app });
    }
  }
  return found;
}

const js = JSON.stringify;
const core = (file: string) => path.join(import.meta.dirname, '../src/manager', file);

/** The manager entries for both entry modules: imported with the rest, so a panel and its loader are there before the data they ask for. */
const linked = ({ names, managers }: Addons) => ({
  imports: managers.map(({ file }, i) => `import addon${i} from ${js(file)};`).join('\n'),
  table: `names: ${js(names)}, addons: [${managers.map(({ addon }, i) => `{ name: ${js(addon)}, manager: addon${i} }`).join(', ')}]`,
});

/**
 * The modules of docs components the manager links, for both entries: today the project's manager
 * file, under the name a docs page knows it by (its path from the project's root, as `docsModules`
 * gives it). Its exports are what a docs page draws.
 */
export type DocsModule = { file: string; name: string };
const docsComponents = (manager?: DocsModule) => ({
  imports: manager ? `import * as docs0 from ${js(manager.file)};` : '',
  // Its default export, when it has one, is what the project gives the manager (`defineManager`).
  // Read by name, not as `docs0.default`: a file with no default export is not a mistake, and the bundler would warn.
  table: `components: { ${manager ? `${js(manager.name)}: docs0` : ''} }, project: ${manager ? "Reflect.get(docs0, 'default')" : 'undefined'}`,
});

/** The browser's entry: the core, the manager entries, and the project's manager file. */
export function clientEntryModule(addons: Addons, manager?: DocsModule) {
  const { imports, table } = linked(addons);
  const docs = docsComponents(manager);
  return `import { start } from ${js(core('client.tsx'))};
${docs.imports}
${imports}
start({ ${table}, ${docs.table} });
`;
}

/** The server render's entry: the same. The endpoints are not in it: they run in Node as the modules they are. */
export function serverEntryModule(addons: Addons, basename: string, manager?: DocsModule) {
  const { imports, table } = linked(addons);
  const docs = docsComponents(manager);
  return `import { serve } from ${js(core('server.tsx'))};
${docs.imports}
${imports}
export default serve({ ${table}, ${docs.table}, basename: ${js(basename)} });
`;
}
