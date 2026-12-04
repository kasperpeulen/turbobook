/// <reference types="vitest/config" />
// Turbobook as a Vite plugin. The user adds `turbobook()` to their own `vite.config.ts`; the
// manager is then served by their dev server under `/__turbobook/`, and built by their `vite build`.
import { existsSync } from 'node:fs';
import { glob } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';

import type { TurbobookOptions as Contract } from '../src/shared/contracts.ts';
import { buildTurbobook } from './build.ts';
import { createRunner } from './vitest/runner.ts';
import { HOST, NAME, NOT_A_TEST_PAGE, storiesProject, told } from './vitest/project.ts';
import { declare, GLOBALS, globalsModule, type Declared } from './declared.ts';
import { createDevMiddleware } from './dev.ts';
import { link, type Link } from './link.ts';
import { missingHalves } from './preview-halves.ts';
import type { Host, Server } from '../src/manager/server.tsx';
import { createRevisions, projectSeed, type Change } from './revisions.ts';
import { addonFile, clientEntryModule, collectAddons, serverEntryModule, type Addons } from './routes.ts';
import { createServerApi } from './server-api.ts';
import { createSignal } from './signal.ts';
import type { StoryEntry } from './story-index.ts';
import type { ServerApi } from '../src/shared/server-api.ts';
import { createStoryPages, entryId, loadEntry, storyPageBundle } from './story-page.ts';

export type TurbobookOptions = {
  /** Globs of story files and hand-written docs pages, from the project root. */
  stories?: string[];
  /** Packages (or local files) that export an addon definition. */
  addons?: string[];
  /** Where the dev server serves Turbobook. The static build is served from Vite's own `base`. */
  base?: string;
  outDir?: string;
  /**
   * Runs of stories outside a tab, which go through Vitest: the ones the dev server is asked for,
   * and the one of a static build. `false`: no such runs; a build then has nothing a story reports.
   * `required: false` lets a build go on without a run, or with stories that fail. `concurrency`
   * is how many story files run at the same time.
   */
  run?: boolean | { concurrency?: number; required?: boolean };
  /**
   * A run from the command line (`vitest`) compares every story with a picture of it that is kept
   * next to its file. Without this, only a story tagged `screenshot`; with it, every story that
   * is not tagged `!screenshot`.
   */
  screenshots?: boolean;
  // The toolbar's tools of the project, and the globals a story starts with: as the contract has them.
} & Pick<Contract, 'tools' | 'initialGlobals'>;

/** The environment that builds the story pages. It is the user's client environment under another name. */
export const PREVIEW = 'turbobook_preview';

const pkgDir = path.join(import.meta.dirname, '..');
/** The Vitest instances that were given the stories project. */
const given = new WeakSet<object>();

export function turbobook({ stories = ['src/**/*.stories.tsx'], addons = [], base = '/__turbobook', outDir = 'turbobook-static', run = true, screenshots = false, ...declarations }: TurbobookOptions = {}): Plugin[] {
  /** `vitest` on a command line: this plugin is then in Vitest's own servers. */
  let underVitest = false;
  let config: ResolvedConfig;
  let found: Promise<Addons> | undefined;
  let declared: Promise<Declared> | undefined;
  let building = false;
  let manager: Promise<Link<Server>> | undefined;
  /** What the dev server does with a change to a file, and what it has to end when it closes. */
  let onChange: ((change: Change) => void) | undefined;
  let closeReports: (() => Promise<void>) | undefined;
  /** The dev server's reads, for the modules of the story pages. */
  let api: ServerApi | undefined;
  const concurrency = typeof run === 'object' ? run.concurrency : undefined;
  const required = typeof run === 'object' ? run.required !== false : true;
  const basename = () => (building ? config.base : base).replace(/\/$/, '');
  const getAddons = () => (found ??= collectAddons(config.root, addons));
  const getDeclared = () => (declared ??= getAddons().then(({ tools }) => declare(tools, declarations)));

  /**
   * Links the manager of this project: the core, both halves of every addon and the user's manager
   * file. Nothing of it passes through the user's Vite config, so the manager is not a guest there.
   * The manager's server is made from each link, with what this plugin gives it: `turbobook` and `live`.
   */
  const linkManager = async ({ turbobook, live, ...options }: Pick<Host, 'turbobook' | 'live'> & { outDir: string; onRelink?: () => void }) => {
    const found = await getAddons();
    const managerFile = ['ts', 'tsx', 'js', 'jsx'].map((extension) => path.join(config.root, `.turbobook/manager.${extension}`)).find(existsSync);
    const linked: Link<Server> = await link({
      pkgDir,
      // Dev and the static build each have their own, so one can run while the other does.
      workDir: path.join(config.root, 'node_modules/.cache/turbobook', building ? 'build' : 'dev'),
      client: clientEntryModule(found, managerFile),
      server: serverEntryModule(found, basename()),
      sources: addons.map((addon) => path.dirname(addonFile(config.root, addon))),
      base: basename(),
      start: (serve: (host: Host) => Server) => serve({ turbobook, live, assets: () => linked.assets() }),
      ...options,
    });
    return linked;
  };

  const main: Plugin = {
    name: 'turbobook',
    enforce: 'pre',

    async config(userConfig, { command, mode }) {
      building = command === 'build' && mode === 'turbobook';
      const root = path.resolve(userConfig.root ?? process.cwd());
      const storyFiles = building ? (await Array.fromAsync(glob(stories, { cwd: root, withFileTypes: true }))).filter((entry) => entry.isFile() && !entry.name.endsWith('.md')).map((entry) => path.relative(root, path.join(entry.parentPath, entry.name))).sort() : [];
      return {
        // The story pages are the user's code and get the user's plugins: this is their client build under another name.
        ...(building && {
          environments: {
            [PREVIEW]: {
              consumer: 'client',
              build: {
                outDir,
                emptyOutDir: false,
                modulePreload: false,
                rolldownOptions: storyPageBundle(root, storyFiles),
              },
            },
          },
        }),
        // The story page imports these before Vite's scanner could have seen it. Without the second
        // line the first story that plays would bring them in, and Vite would load its page again.
        optimizeDeps: {
          // Vite looks for dependencies from the app's pages. With the story files next to those, what a
          // story imports is found before its first run, and not by it: that would load its page again.
          entries: ['**/*.html', ...stories.filter((pattern) => !pattern.endsWith('.md'))],
          include: [
            ...['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom', 'react-dom/client'],
            ...['@testing-library/dom', '@testing-library/user-event', '@testing-library/jest-dom/matchers', '@vitest/expect', '@vitest/spy', '@vitest/utils/error', '@jridgewell/trace-mapping'].map((name) => `turbobook > ${name}`),
          ],
        },
        ...(building && {
          builder: {
            buildApp: (builder) =>
              buildTurbobook(builder, {
                config,
                link: (outDir, turbobook) => linkManager({ outDir, turbobook, live: false }),
                addons: getAddons,
                declared: getDeclared,
                stories,
                basename: basename(),
                outDir,
                preview: PREVIEW,
                run: run ? { concurrency, required } : false,
              }),
          },
        }),
      };
    },

    configResolved(resolved) {
      config = resolved;
      // `vitest` on a command line, or an editor's: this config is then resolved for one of Vitest's servers.
      underVitest = resolved.plugins.some((plugin) => plugin.name === 'vitest' || plugin.name.startsWith('vitest:'));
    },

    async resolveId(source, importer, options) {
      if (source === GLOBALS) return `\0${source}`;
      const entry = entryId(basename(), source);
      if (entry) return entry;
      // The story page's runtime lives in this package, but it renders the user's components:
      // its React is the host app's React, not the one this package depends on for the manager.
      if (importer?.startsWith(path.join(pkgDir, 'src/preview')) && /^react(-dom)?(\/|$)/.test(source)) {
        return this.resolve(source, path.join(config.root, 'index.html'), { ...options, skipSelf: true });
      }
    },

    async load(id) {
      // The one crossing from the plugin's options to a story page: the globals a story starts with.
      if (id === `\0${GLOBALS}`) return globalsModule(await getDeclared());
      // Under Vitest the file itself is the story's tests, and `?story` is its code (see `turbobook:vitest`).
      if (api) return loadEntry(api, id, underVitest ? '?story' : '');
    },

    // An addon's half for the story page is the preview file's to import. One that it leaves out is said, every time the file is compiled.
    transform: {
      filter: { id: /\/\.turbobook\/preview\.[jt]sx?$/ },
      async handler(code, id) {
        if (path.dirname(path.dirname(id)) !== config.root) return;
        const missing = await missingHalves(id, code, (await getAddons()).previews, async (source) => (await this.resolve(source, id))?.id);
        for (const { addon, file } of missing) {
          this.warn(`The addon "${addon}" has a half for the story page, ${path.relative(config.root, file)}, and ${path.relative(config.root, id)} does not import it. Until that file imports it and lists it in \`addons\`, the addon does nothing in a story.`);
        }
      },
    },

    async configureServer(server) {
      const client = server.environments.client;
      const signal = createSignal();

      // A story's revision is that of its file and all that file loads; the project's is that of the preview file.
      const seed = projectSeed(config);
      const revisions = createRevisions(client, seed);
      const previewFile = ['ts', 'tsx', 'js', 'jsx'].map((extension) => `/.turbobook/preview.${extension}`).find((file) => existsSync(path.join(config.root, file)));
      const rootOf = (story: StoryEntry | null) => (story ? story.importPath : previewFile);
      const rev = (story: StoryEntry | null) => {
        const url = rootOf(story);
        return url ? revisions.of(url) : Promise.resolve(seed);
      };

      // A run asks this server for the story pages, at the address it listens on. A server that is
      // only a middleware of another one has no address of its own, so no runs either.
      const origin = () => new URL(server.resolvedUrls?.local[0] ?? server.resolvedUrls?.network[0] ?? 'http://localhost').origin;
      const runner =
        run && !underVitest && server.httpServer
          ? createRunner({
              root: config.root,
              base: basename(),
              origin,
              concurrency,
              inPlace: process.env.TURBOBOOK_INPLACE !== '0',
              quiet: true,
              onUnavailable: (reason) => server.config.logger.warn(`Turbobook: nothing to run the stories with (${reason}).`),
            })
          : undefined;

      const state = createServerApi({
        root: config.root,
        base: basename(),
        stories,
        declared: getDeclared,
        resolve: async (source, importer) => (await client.pluginContainer.resolveId(source, importer))?.id,
        rev,
        signal,
        runner,
        reportsFile: path.join(config.root, 'node_modules/.cache/turbobook/reports.json'),
        live: true,
      });
      api = state.api;
      if (underVitest) {
        // Vitest's own server serves the story pages: it needs those, and nothing of the manager.
        const pages = createStoryPages(server, basename(), state.api);
        server.middlewares.use((req, res, next) => {
          const pathname = new URL(req.url ?? '', 'http://localhost').pathname;
          if (!pathname.startsWith(`${basename()}/preview/`)) return next();
          void pages(pathname.slice(basename().length), req, res, next);
        });
        return;
      }
      // Linked once now, and again whenever a file of the manager's graph changes. The manager has no
      // hot module replacement, so a browser loads the new files by loading the page again.
      const managerDir = path.join(config.root, 'node_modules/.cache/turbobook/dev/client');
      manager = linkManager({ outDir: managerDir, turbobook: state.answering, live: { epoch: signal.epoch, at: signal.at }, onRelink: () => signal.bump('link') });
      const middleware = createDevMiddleware(server, { base: basename(), api: state.api, signal, manager, managerDir, run: state.run, watch: state.watch });

      // A change to a file. Which revisions are other ones now, and who has to hear, is worked out
      // for a batch at a time, a moment later.
      let files: string[] = [];
      let pending: NodeJS.Timeout | undefined;
      let working: Promise<unknown> = Promise.resolve();
      onChange = (change) => {
        if (change.file.includes('/node_modules/') || change.file.startsWith(path.join(config.root, outDir))) return;
        revisions.reached(change);
        files.push(change.file);
        clearTimeout(pending);
        pending = setTimeout(() => {
          const batch = files;
          files = [];
          working = working.then(async () => {
            const changed = new Set(await revisions.settle());
            await state.changed(batch, (story) => changed.has(rootOf(story)!));
          }).catch((error) => server.config.logger.error(`Turbobook: ${error?.stack ?? error}`));
        }, 30);
      };
      // With hot updates switched off Vite does not call `hotUpdate`, so the watcher has to say it.
      const TYPES: Record<string, Change['type']> = { add: 'create', change: 'update', unlink: 'delete' };
      if (server.config.server.hmr === false) server.watcher.on('all', (event, file) => TYPES[event] && onChange?.({ type: TYPES[event], file }));
      closeReports = async () => {
        clearTimeout(pending);
        signal.close();
        state.close();
        await runner?.close();
      };
      // Registered directly, so it runs before Vite's own middlewares and before whatever the host adds.
      server.middlewares.use(middleware);
      if (!server.config.isProduction) server.config.logger.info(`  Turbobook: ${basename()}/`);
      // The link is set up before the server goes on (see the note on NODE_ENV in `link.ts`). It
      // bundles in the background; the first page waits for it.
      await manager.catch((error) => server.config.logger.error(`Turbobook: the manager could not be linked.\n${error?.stack ?? error}`));
    },

    // Vite calls this after it has told its module graph about the file. A listener on the watcher
    // runs before that, and what it then works out can be the state before the change.
    hotUpdate({ type, file }) {
      if (this.environment.name !== 'client') return;
      onChange?.({ type, file });
      // A story file that is gone: a page that has it loaded keeps what it has. Vite would have the
      // page import the file again, which can only fail.
      if (type === 'delete' && stories.some((pattern) => path.matchesGlob(path.relative(config.root, file), pattern))) return [];
    },

    // The dev server is closing (or restarting): stop watching the manager's files, write the reports, close the browser.
    async closeBundle() {
      const closing = manager;
      manager = undefined;
      await Promise.all([closeReports?.(), closing?.then((linked) => linked.close(), () => undefined)]);
      onChange = closeReports = undefined;
    },
  };

  /**
   * What only `vitest` on a command line uses. Vitest reads the project's Vite config, finds this
   * plugin in it, and is given a project of its own for the stories: there is no Vitest config to write.
   */
  const tests: Plugin = {
    name: 'turbobook:vitest',
    enforce: 'pre',

    // The project that runs the stories is the one named `turbobook`. What only this plugin knows
    // is filled in here, in place: what the config it extends says about other tests (`include`,
    // `setupFiles`) is not for this one.
    config(userConfig) {
      const test = userConfig.test;
      const name = typeof test?.name === 'object' ? test.name.label : test?.name;
      if (!test || name !== NAME) return;
      test.include = stories.filter((pattern) => !pattern.endsWith('.md'));
      test.setupFiles = [];
      test.provide = { ...test.provide, turbobook: told({ base: basename(), inPlace: process.env.TURBOBOOK_INPLACE !== '0' }) } as never;
    },

    // A config that does not list that project itself is given it: there is no Vitest config to write.
    async configureVitest({ vitest, project, injectTestProjects }) {
      // Once per Vitest: the hook is called for every project that has this plugin, all at the same
      // time. A browser project is there once per browser, as `turbobook (chromium)`.
      if (given.has(vitest) || vitest.projects.some((project) => project.name.replace(/ \(.*\)$/, '') === NAME)) return;
      given.add(vitest);
      // It extends the config this plugin is in, which need not be the root's: a workspace lists its apps as projects.
      await injectTestProjects({ ...(await storiesProject()), extends: project.vite.config.configFile || true, root: project.config.root });
    },

    // Under Vitest a story file is a test file: one test per story, and none of the file's own
    // code. The story's page asks for the same file as `?story` and gets the code. The test file
    // names that module in an import it never makes, so Vitest's module graph knows that a change
    // to the story file, or to anything it loads, is a change to these tests.
    // Whatever a module imports from a story file is the file's code, not its tests: only Vitest's
    // test page asks for the file by itself.
    async resolveId(source, importer, options) {
      if (!underVitest || !importer || source.includes('?') || !source.includes('.stories')) return;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (resolved && /\.stories\.[jt]sx?$/.test(resolved.id)) return { ...resolved, id: `${resolved.id}?story` };
    },

    async load(id) {
      const [file, query] = id.split('?');
      if (!underVitest || !api || !/\.stories\.[jt]sx?$/.test(file) || new URLSearchParams(query).has('story')) return;
      const here = [...(await api.index()).entries.values()].filter((entry): entry is StoryEntry => entry.type === 'story' && path.join(config.root, entry.importPath) === file);
      if (here.length === 0) return;
      const shot = (story: StoryEntry) => !story.tags.includes('!screenshot') && (screenshots || story.tags.includes('screenshot'));
      const each = here.map((story) => `test(${JSON.stringify(story.exportName)}, (context) => runStory(${JSON.stringify(story.id)}, context${shot(story) ? ', { screenshot: true }' : ''}));`);
      return `import { test } from 'vitest';\nimport { runStory } from ${JSON.stringify(`/@fs${HOST}`)};\nexport const story = () => import(${JSON.stringify(`/@fs${file}?story`)});\n${each.join('\n')}\n`;
    },

    // Vitest's server rewrites every dynamic import to a call of a global of its test page. A story
    // page it serves is not that page, so it gets what Vitest gives a worker.
    transformIndexHtml(html, { path: url }) {
      if (!underVitest || !url.includes('/preview/')) return;
      return [{ tag: 'script', injectTo: 'head-prepend', children: NOT_A_TEST_PAGE }];
    },
  };

  return [main, tests];
}
