// The endpoints of the addons, loaded in Node. An addon names its endpoints as a module (`api`),
// not as an import, because its Node half must run from any folder: one outside the project has no
// `turbobook` that Node can find from there. So the module is loaded through Vite's module runner,
// which resolves every package from the project, as the project's own Vite does, and leaves it to
// Node to load: Turbobook and Hono are then the very copies the plugin has. The addon's own files
// are compiled as TypeScript, and in dev a change to one of them loads the endpoints again.
import path from 'node:path';

import type { Hono } from 'hono';
import { runnerImport, type Plugin } from 'vite';

import type { Half } from './addons.ts';

export type Api = { name: string; app: Hono<any, any, any>; files: string[] };

/** Every package is the project's, and Node loads it as it is: one copy of Turbobook and of Hono for the plugin and the addons. */
const packagesOf = (root: string): Plugin => ({
  name: 'turbobook:packages',
  enforce: 'pre',
  async resolveId(source, importer) {
    if (!importer || source.startsWith('.') || source.startsWith('\0') || path.isAbsolute(source))
      return;
    const found = await this.resolve(source, path.join(root, 'index.html'), { skipSelf: true });
    return found && { id: found.id, external: true };
  },
});

/** One addon's endpoints: its app, and the files it was made from, which are what a change to means loading it again. */
export async function loadApi({ addon, file }: Half, root: string): Promise<Api> {
  const { module, dependencies } = await runnerImport<{ default?: Hono<any, any, any> }>(file, {
    root,
    logLevel: 'error',
    plugins: [packagesOf(root)],
  });
  const app = module.default;
  if (!app || typeof app.request !== 'function' || !Array.isArray(app.routes))
    throw new Error(
      `The endpoints of the addon "${addon}", ${file}, have no app as their default export. Make one with \`createApi()\` of "turbobook/server".`,
    );
  return { name: addon, app, files: [file, ...dependencies] };
}

export const loadApis = (apis: Half[], root: string) =>
  Promise.all(apis.map((api) => loadApi(api, root)));
