// What every story's parameters are, without running a story and without a build: Vite's dev server
// serves one module that imports the project's preview file and every story file, a browser
// imports it, and each story hands over the parameters it composed (`Story.composed.parameters`).
// The project's own Vite config and plugins are used; Turbobook's plugin is left out, since a story
// file is a module like any other.
// Usage: pnpm node tools/extract.ts [project=host] [globs=src/**/*.stories.tsx] [out.json]
//   CONDITIONS=storybook  export conditions the project resolves by
//   BARE=1                without the project's Vite config
import { existsSync, globSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { chromium } from 'playwright-core';
import {
  createServer,
  loadConfigFromFile,
  mergeConfig,
  type InlineConfig,
  type Plugin,
  type PluginOption,
} from 'vite';

const started = performance.now();
const since = () => Math.round(performance.now() - started);
const root = path.resolve(process.argv[2] ?? 'host');
const patterns = (process.argv[3] ?? 'src/**/*.stories.tsx').split(',');
const launching = chromium
  .launch()
  .then(async (browser) => ({ browser, page: await browser.newPage(), at: since() }));

const files = patterns
  .flatMap((pattern) =>
    globSync(pattern, {
      cwd: root,
      exclude: (name) => name === '__screenshots__' || name === 'node_modules',
    }),
  )
  .map((file) => path.resolve(root, file));
const entry = path.join(root, 'node_modules/.extract-entry.ts');
// The project's preview file comes first, as on a story page: what it sets up is there when a story file is imported.
const previewFile = path.join(root, '.turbobook/preview.tsx');
writeFileSync(
  entry,
  `${existsSync(previewFile) ? `import ${JSON.stringify(previewFile)};\n` : ''}${files.map((file, index) => `import * as m${index} from ${JSON.stringify(file)};`).join('\n')}
const files = ${JSON.stringify(files.map((file) => path.relative(root, file)))};
export default [${files.map((_, index) => `m${index}`).join(', ')}].flatMap((module, index) =>
  Object.entries(module as Record<string, { composed?: { parameters: unknown } }>)
    .filter(([, value]) => value?.composed)
    .map(([name, value]) => ({ file: files[index], name, parameters: JSON.parse(JSON.stringify(value.composed!.parameters)) })),
);
`,
);
/** A folder outside the workspace has no packages of its own: it gets the project's. Only this repository needs it. */
const outside: Plugin = {
  name: 'outside',
  async resolveId(source, importer, options) {
    if (importer?.includes('/outside-addon/') && !source.startsWith('.'))
      return this.resolve(source, path.join(root, 'index.html'), { ...options, skipSelf: true });
  },
};
/** A stylesheet is nothing here: no story is shown. */
const noCss: Plugin = {
  name: 'no-css',
  enforce: 'pre',
  load: (id) => (/\.css($|\?)/.test(id) ? { code: '', moduleType: 'js' } : undefined),
};
/**
 * The project's own Vite config, with its plugins, without Turbobook's: a story file is a module
 * like any other, and nothing of Turbobook is needed to import one. BARE=1 leaves the project's
 * config out too. CONDITIONS names the export conditions a project resolves by (Storybook's own
 * UI swaps a module for a mock under `storybook`).
 */
const own = process.env.BARE
  ? undefined
  : await loadConfigFromFile({ command: 'serve', mode: 'development' }, undefined, root);
const withoutTurbobook = (plugins: PluginOption): PluginOption =>
  Array.isArray(plugins)
    ? plugins.map(withoutTurbobook)
    : plugins && 'name' in plugins && plugins.name.startsWith('turbobook')
      ? undefined
      : plugins;
const config: InlineConfig = mergeConfig(
  { ...own?.config, plugins: withoutTurbobook(own?.config.plugins ?? []) },
  {
    root,
    configFile: false,
    logLevel: process.env.LOG ?? 'silent',
    resolve: {
      dedupe: ['react', 'react-dom'],
      ...(process.env.CONDITIONS && {
        conditions: [
          ...process.env.CONDITIONS.split(','),
          'module',
          'browser',
          'development|production',
        ],
      }),
    },
    plugins: [outside, noCss],
    server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
  },
);

const server = await (await createServer(config)).listen();
// The server compiles the module and everything it imports before the page asks, so a package
// that Vite finds only then and bundles ahead (which makes a page load again) is found here.
const url = `/@fs${entry}`;
await server.environments.client.warmupRequest(url);
await server.waitForRequestsIdle();
const serving = since();
const { page } = await launching;
let requests = 0;
page.on('request', () => requests++);
// Any page of the server's origin: the module is imported into it.
await page.goto(`${server.resolvedUrls!.local[0]!}@vite/env`);
const stories = await page.evaluate(
  async (url) => ((await import(url)) as { default: unknown[] }).default,
  url,
);
const done = since();
if (process.argv[4]) writeFileSync(process.argv[4], JSON.stringify(stories, null, 2));
console.log(
  JSON.stringify({
    files: files.length,
    stories: stories.length,
    servingMs: serving,
    browserReadyMs: (await launching).at,
    requests,
    totalMs: done,
  }),
);
process.exit(0);
