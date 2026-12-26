// The Vite half: `vitest-plugin-tanstack-cloudflare`, which runs a TanStack Start app and its
// Cloudflare Worker in the tab of a Vitest test, on a story page too. Under Vitest nothing is left
// to do here. A story page is another tab than Vitest's, and needs two things of a test's:
//
// - Start's own plugin compiles the app and does not serve it, as in a run of tests.
// - The plugin's setup file runs before anything else of the page.
import type { ConfigEnv, Plugin, PluginOption, UserConfig } from 'vite';

const SETUP = 'virtual:turbobook/tanstack-cloudflare/setup';

/**
 * What the setup file imports from Vitest, on a page that has none. The renderer opens and closes
 * the app around a story itself (`src/index.ts`), so the hooks of a test have nothing to do.
 */
const VITEST: Record<string, string> = {
  vitest: `const none = () => {};
export { none as beforeEach, none as afterEach, none as afterAll };
export const expect = {};
export const vi = { isFakeTimers: () => false };`,
  'vitest/browser': `export const page = { getByText: () => ({}) };`,
};

/**
 * Has the app of `tanstackCloudflare()` run on story pages:
 *
 *     plugins: [storyPages(tanstackCloudflare({ d1: { DB: { migrations: 'drizzle' } } })), react(), turbobook()]
 */
export function storyPages(tanstackCloudflare: PluginOption): PluginOption {
  // How Start knows a run of tests, together with the mode (`isVitestRun` of its plugin).
  process.env.VITEST ??= 'true';
  return [asInATest(tanstackCloudflare), storyPage()];
}

/** The plugins as Vitest has them: each is told that this is a run of tests. */
async function asInATest(option: PluginOption): Promise<Plugin[]> {
  const plugin = await option;
  if (!plugin) return [];
  if (Array.isArray(plugin)) return (await Promise.all(plugin.map(asInATest))).flat();
  const told = <This, Result>(
    hook: (this: This, config: UserConfig, env: ConfigEnv) => Result,
  ): typeof hook =>
    function (config, env) {
      return hook.call(this, config, { ...env, command: 'serve', mode: 'test' });
    };
  const { apply, config } = plugin as Plugin;
  if (typeof apply === 'function') (plugin as Plugin).apply = told(apply);
  if (typeof config === 'function') (plugin as Plugin).config = told(config);
  else if (config) config.handler = told(config.handler);
  return [plugin as Plugin];
}

function storyPage(): Plugin {
  let setup: string[] = [];
  let underVitest = false;
  return {
    name: 'turbobook:tanstack-cloudflare',
    enforce: 'pre',
    config(_config, { command }) {
      if (command === 'build')
        throw new Error(
          'Turbobook: a static build of a TanStack Start app is not there yet. vitest-plugin-tanstack-cloudflare asks a dev server for the modules of the app.',
        );
      // The story, the renderer and the Worker share one database: one copy of what holds it.
      return { resolve: { dedupe: ['vitest-plugin-tanstack-cloudflare'] } };
    },
    configResolved(config) {
      underVitest = config.plugins.some(({ name }) => name === 'vitest');
      setup = [
        (config as { test?: { setupFiles?: string | string[] } }).test?.setupFiles ?? [],
      ].flat();
    },
    resolveId: {
      order: 'pre',
      handler(source, importer) {
        if (source === SETUP) return `\0${SETUP}`;
        if (underVitest || !Object.hasOwn(VITEST, source)) return;
        if (importer?.includes('/vitest-plugin-tanstack-cloudflare/'))
          return `\0${SETUP}/${source}`;
      },
    },
    load(id) {
      // Under Vitest the setup file has run by now.
      if (id === `\0${SETUP}`)
        return underVitest ? '' : setup.map((file) => `import ${JSON.stringify(file)};`).join('\n');
      if (id.startsWith(`\0${SETUP}/`)) return VITEST[id.slice(SETUP.length + 2)];
    },
    // Before the page's own script. The plugin compiles every async function of the page to a call
    // of what this sets up. The renderer imports it again, to wait until it is done.
    transformIndexHtml(_html, { path }) {
      if (underVitest || !path.includes('/preview/')) return;
      return [{ tag: 'script', attrs: { type: 'module', src: `/@id/${SETUP}` }, injectTo: 'head' }];
    },
  };
}
