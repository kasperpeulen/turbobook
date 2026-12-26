// The Vite half: `vitest-plugin-tanstack-cloudflare`, which runs a TanStack Start app and its
// Cloudflare Worker in the tab of a Vitest test, on a story page too, in dev and in a static build.
import { PREVIEW } from 'turbobook/vite';
import type { EnvironmentModuleNode, Plugin, PluginOption } from 'vite';

/** What the plugin sets up before anything else of a page that is not a Vitest test's. */
const SETUP = 'vitest-plugin-tanstack-cloudflare/standalone';
/** The app's Worker, as the plugin has it: everything the Worker is made of is imported by it. */
const WORKER = '\0virtual:tanstack-cloudflare/main';

/**
 * Has the app of `tanstackCloudflare()` run on story pages. The plugin is the project's own, so
 * there is one copy of it, and gets the options as they are:
 *
 *     plugins: [storyPages(tanstackCloudflare, { d1: { DB: { migrations: 'drizzle' } } }), react(), turbobook()]
 */
export function storyPages<TOptions extends { serverEnvironment?: string }>(
  tanstackCloudflare: (options: TOptions) => PluginOption,
  options?: Omit<TOptions, 'serverEnvironment'>,
): PluginOption {
  // The story pages are an environment of their own in a build, and the Worker is in them.
  return [tanstackCloudflare({ ...options, serverEnvironment: PREVIEW } as TOptions), storyPage()];
}

const storyPage = (): Plugin => ({
  name: 'turbobook:tanstack-cloudflare',
  enforce: 'pre',
  // The story, the renderer and the Worker share one database: one copy of what holds it.
  config: () => ({ resolve: { dedupe: ['vitest-plugin-tanstack-cloudflare'] } }),
  // Before the rest of the page's own script. A Vitest test does not load that, and has its own setup.
  transform: {
    filter: { id: /\/turbobook\/src\/preview\/page\.ts$/ },
    handler: (code) => ({ code: `import ${JSON.stringify(SETUP)};${code}`, map: null }),
  },
  // A document runs the app once. Replaced in place, a file of it would bring a second Worker next
  // to the one that answers. So the page loads again; a story's own file is still replaced.
  hotUpdate({ modules }) {
    if (this.environment.name !== 'client') return;
    if (!isIn(this.environment.moduleGraph.getModuleById(WORKER), modules)) return;
    this.environment.hot.send({ type: 'full-reload' });
    return [];
  },
});

/** Whether `root` imports one of these, itself or through what it imports. */
function isIn(root: EnvironmentModuleNode | undefined, modules: EnvironmentModuleNode[]) {
  const seen = new Set(modules);
  for (const module of seen) for (const importer of module.importers) seen.add(importer);
  return root !== undefined && seen.has(root);
}
