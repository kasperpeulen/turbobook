// Turbobook as a Vite plugin. The user adds `turbobook()` to their own `vite.config.ts`; the
// manager is then served by their dev server under `/__turbobook/`, and built by their `vite build`.
import { existsSync } from 'node:fs';
import { glob } from 'node:fs/promises';
import path from 'node:path';

import { normalizePath, type Plugin, type ResolvedConfig } from 'vite';

import type { Host, Server } from '../src/manager/server.tsx';
import { createApp, type App } from '../src/server/app.ts';
import { storyPageUrl, type TurbobookOptions } from '../src/shared/contracts.ts';
import type { ServerApi } from '../src/shared/server-api.ts';
import {
  clientEntryModule,
  collectAddons,
  serverEntryModule,
  type Addons,
  type Half,
} from './addons.ts';
import { loadApi, loadApis } from './apis.ts';
import { buildTurbobook } from './build.ts';
import { BUILT_IN } from './builtin.ts';
import { createCollector } from './collector.ts';
import { createDevMiddleware } from './dev.ts';
import { link, type Link } from './link.ts';
import { docsModules, managerFileOf, mdxStories } from './mdx.ts';
import { missingHalves } from './preview-halves.ts';
import { findRenderer, type ProjectRenderer } from './renderer.ts';
import { createRevisions, projectSeed, type Change } from './revisions.ts';
import { createServerApi } from './server-api.ts';
import { createSignal } from './signal.ts';
import type { StoryEntry } from './story-index.ts';
import { entryId, loadEntry, storyPageBundle } from './story-page.ts';

export type { Addon, Tool, TurbobookOptions } from '../src/shared/contracts.ts';
export type { Renderer } from './renderer.ts';

/** The environment that builds the story pages. It is the user's client environment under another name. */
export const PREVIEW = 'turbobook_preview';

const pkgDir = path.join(import.meta.dirname, '..');

const previewFile = (root: string) =>
  ['ts', 'tsx', 'js', 'jsx']
    .map((extension) => path.join(root, `.turbobook/preview.${extension}`))
    .find(existsSync);

export function turbobook({
  stories = ['src/**/*.stories.{ts,tsx,js,jsx}', 'src/**/*.mdx'],
  addons = [],
  base = '/__turbobook',
  outDir = 'turbobook-static',
  collector = true,
  strict = false,
}: TurbobookOptions = {}): Plugin[] {
  let config: ResolvedConfig;
  let found: Addons | undefined;
  let renderer: Promise<ProjectRenderer | undefined> | undefined;
  let building = false;
  let manager: Promise<Link<Server>> | undefined;
  /** What the dev server does with a change to a file, and what it has to end when it closes. */
  let onChange: ((change: Change) => void) | undefined;
  let closeReports: (() => Promise<void>) | undefined;
  /** The dev server's reads, for the modules of the story pages. */
  let api: ServerApi | undefined;
  const concurrency = typeof collector === 'object' ? collector.concurrency : undefined;
  const basename = () => (building ? config.base : base).replace(/\/$/, '');
  // What is core comes first, in the shape of an addon. A name twice, or a file an addon names
  // that is not there, stops here: when the dev server starts or the Turbobook build begins.
  const getAddons = () => (found ??= collectAddons([...BUILT_IN, ...addons]));
  /** The renderer the project's preview file imports `definePreview` from. Without one, there is nothing to read a component's props with. */
  const getRenderer = () =>
    (renderer ??= findRenderer(previewFile(config.root)).then(
      (found) => {
        if (!found)
          config.logger.warn(
            'Turbobook: .turbobook/preview does not import definePreview from a renderer (@turbobook/react), so the props of a component are known only once its story has run.',
          );
        return found;
      },
      // What cannot be followed (an alias, a file of the project that re-exports it) is said once, and the project goes on without.
      (error) => {
        config.logger.warn(
          `Turbobook: the renderer could not be found from .turbobook/preview, so the props of a component are known only once its story has run, and a docs page's JSX is React's. Import definePreview from the renderer's package.\n${error?.message ?? error}`,
        );
        return undefined;
      },
    ));

  /**
   * Links the manager of this project: the core, the manager entry of every addon and the user's
   * manager file. Nothing of it passes through the user's Vite config, so the manager is not a
   * guest there. The manager's server is made from each link, with what this plugin gives it: the
   * API to ask (`request`) and `live`.
   */
  const linkManager = async ({
    request,
    live,
    ...options
  }: Pick<Host, 'request' | 'live'> & { outDir: string; onRelink?: () => void }) => {
    const found = getAddons();
    const managerFile = managerFileOf(config.root);
    const manager = managerFile
      ? { file: managerFile, name: Object.values(docsModules(config.root).components)[0] }
      : undefined;
    const linked: Link<Server> = await link({
      pkgDir,
      // Dev and the static build each have their own, so one can run while the other does.
      workDir: path.join(config.root, 'node_modules/.cache/turbobook', building ? 'build' : 'dev'),
      client: clientEntryModule(found, manager),
      server: serverEntryModule(found, basename(), manager),
      // The project's own folder too: its docs components use the manager's Tailwind classes.
      sources: [...found.sources, ...(managerFile ? [path.dirname(managerFile)] : [])],
      base: basename(),
      start: (serve: (host: Host) => Server) =>
        serve({ request, live, assets: () => linked.assets() }),
      ...options,
    });
    return linked;
  };

  const core: Plugin = {
    name: 'turbobook',
    enforce: 'pre',

    async config(userConfig, { command, mode }) {
      building = command === 'build' && mode === 'turbobook';
      const root = path.resolve(userConfig.root ?? process.cwd());
      const leftToVite =
        !userConfig.optimizeDeps?.entries &&
        !userConfig.build?.rolldownOptions?.input &&
        !userConfig.build?.rollupOptions?.input;
      const storyFiles = building
        ? (await Array.fromAsync(glob(stories, { cwd: root }))).sort()
        : [];
      // Turbobook is at work: the dev server or its own build, not the app's own build.
      const active = command === 'serve' || building;
      if (active) getAddons();
      return {
        // An addon's preview entry imports `turbobook/preview` and `turbobook/contracts`, and an
        // addon can be a folder outside the project with nothing installed next to it. Its story
        // page then has the project's Turbobook, as every other part of the page does.
        ...(active && { resolve: { dedupe: ['turbobook'] } }),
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
          // Only for a project that leaves the entries to Vite. The first lines are what Vite looks at
          // by itself (`computeEntries`), less the static build, which is a folder full of pages.
          ...(leftToVite && {
            entries: [
              '**/*.html',
              '!**/__tests__/**',
              '!**/coverage/**',
              `!**/${outDir}/**`,
              ...stories.filter((pattern) => !pattern.endsWith('.mdx')),
            ],
          }),
          include: [
            ...[
              '@testing-library/dom',
              '@testing-library/user-event',
              '@testing-library/jest-dom/matchers',
              '@vitest/expect',
              '@vitest/spy',
              '@vitest/utils/error',
              '@jridgewell/trace-mapping',
            ].map((name) => `turbobook > ${name}`),
          ],
        },
        // The dev server watches the project's folder, and the static build is written into it. Vite
        // leaves out its own `build.outDir`, which in dev is not this one: a build next to a running
        // dev server made it load every open page again, once per page the build wrote.
        // (`watch: null` is a user who switched watching off, and stays that.)
        ...(command === 'serve' &&
          userConfig.server?.watch !== null && {
            server: {
              watch: {
                ignored: [
                  (file: string) =>
                    `${normalizePath(file)}/`.startsWith(
                      `${normalizePath(path.resolve(root, outDir))}/`,
                    ),
                ],
              },
            },
          }),
        ...(building && {
          builder: {
            buildApp: (builder) =>
              buildTurbobook(builder, {
                config,
                link: (outDir, request) => linkManager({ outDir, request, live: false }),
                addons: getAddons(),
                previewFile: previewFile(root),
                renderer: getRenderer,
                stories,
                basename: basename(),
                outDir,
                preview: PREVIEW,
                collector: collector ? { concurrency } : false,
                strict,
              }),
          },
        }),
      };
    },

    configResolved(resolved) {
      config = resolved;
    },

    resolveId(source) {
      return entryId(basename(), source);
    },

    async load(id) {
      if (api) return loadEntry(api, id);
    },

    // An addon's half for the story page is the preview file's to import. One that it leaves out is said, every time the file is compiled.
    transform: {
      filter: { id: /\/\.turbobook\/preview\.[jt]sx?$/ },
      async handler(code, id) {
        if (path.dirname(path.dirname(id)) !== config.root) return;
        const missing = await missingHalves(
          id,
          code,
          getAddons().previews,
          async (source) => (await this.resolve(source, id))?.id,
        );
        for (const { addon, file } of missing) {
          this.warn(
            `The addon "${addon}" has a preview entry, ${path.relative(config.root, file)}, and ${path.relative(config.root, id)} does not import it. Until that file imports it and lists it in \`addons\`, the addon does nothing in a story.`,
          );
        }
      },
    },

    async configureServer(server) {
      const client = server.environments.client;
      const signal = createSignal();

      // A story's revision is that of its file and all that file loads; the project's is that of the preview file.
      // The renderer's half for Node loads TypeScript: started now, it is not the first page's to wait for.
      void getRenderer();
      const seed = projectSeed(config);
      const revisions = createRevisions(client, seed);
      const preview = previewFile(config.root);
      const rootOf = (story: StoryEntry | null) =>
        story ? story.importPath : preview && `/${path.relative(config.root, preview)}`;
      const rev = (story: StoryEntry | null) => {
        const url = rootOf(story);
        return url ? revisions.of(url) : Promise.resolve(seed);
      };

      // The browser asks this server for the story pages, at the address it listens on. A server
      // that is only a middleware of another one has no address of its own, so no browser either.
      const origin = () =>
        new URL(
          server.resolvedUrls?.local[0] ?? server.resolvedUrls?.network[0] ?? 'http://localhost',
        ).origin;
      const browser =
        collector && server.httpServer
          ? createCollector({
              url: (storyId) =>
                origin() + storyPageUrl(basename(), { storyId, args: {}, globals: {} }),
              concurrency,
              onUnavailable: (reason) =>
                server.config.logger.warn(
                  `Turbobook: no browser to run the stories in (${reason}). Pages are served without what a story reports: its values, its height, the toolbar menus.`,
                ),
            })
          : undefined;

      const state = createServerApi({
        root: config.root,
        base: basename(),
        stories,
        previewFile: preview,
        renderer: getRenderer,
        onProblems: (problems) =>
          problems.forEach(({ file, line, message }) =>
            server.config.logger.warn(
              `Turbobook: ${file}:${line}: ${message}, so the toolbar leaves it out. The server reads the toolbar from the preview file without running it: what is there is a literal.`,
            ),
          ),
        resolve: async (source, importer) =>
          (await client.pluginContainer.resolveId(source, importer))?.id,
        rev,
        signal,
        collector: browser,
        reportsFile: path.join(config.root, 'node_modules/.cache/turbobook/reports.json'),
        live: true,
      });
      api = state.api;
      // The API runs here, in this process: the core's endpoints and those the addons name, loaded
      // as the modules they are. When a file one of them was made from changes, that one is loaded
      // again, and the open pages load again too, as for a change to the manager.
      // By the addon's name, in the order of the list, one load after the other: two saves in a row
      // load twice, and the later one wins. A load that fails, or an app that breaks a rule of the
      // API, changes nothing: the endpoints before stay.
      const loaded = new Map(
        (await loadApis(getAddons().apis, config.root)).map((api) => [api.name, api]),
      );
      let app: App = createApp([...loaded.values()], state.answering);
      let reloading = Promise.resolve();
      const reload = (half: Half) =>
        (reloading = reloading.then(async () => {
          try {
            const next = await loadApi(half, config.root);
            const apis = new Map(loaded).set(half.addon, next);
            app = createApp([...apis.values()], state.answering);
            loaded.set(half.addon, next);
            server.watcher.add(next.files);
            signal.bump('link');
          } catch (error) {
            server.config.logger.error(
              `Turbobook: the endpoints of the addon "${half.addon}" could not be loaded again. The ones before stay.\n${(error as Error)?.stack ?? error}`,
            );
          }
        }));
      server.watcher.add([...loaded.values()].flatMap((api) => api.files));
      server.watcher.on('change', (file) => {
        const half = getAddons().apis.find((half) => loaded.get(half.addon)?.files.includes(file));
        if (half) void reload(half);
      });
      // Linked once now, and again whenever a file of the manager's graph changes. The manager has no
      // hot module replacement, so a browser loads the new files by loading the page again.
      const managerDir = path.join(config.root, 'node_modules/.cache/turbobook/dev/client');
      manager = linkManager({
        outDir: managerDir,
        request: (path, init) => app.request(path, init),
        live: { epoch: signal.epoch, at: signal.at },
        onRelink: () => signal.bump('link'),
      });
      const middleware = createDevMiddleware(server, {
        base: basename(),
        api: state.api,
        app: () => app,
        signal,
        manager,
        managerDir,
      });

      // A change to a file. Which revisions are other ones now, and who has to hear, is worked out
      // for a batch at a time, a moment later.
      let files: string[] = [];
      let pending: NodeJS.Timeout | undefined;
      let working: Promise<unknown> = Promise.resolve();
      onChange = (change) => {
        if (
          change.file.includes('/node_modules/') ||
          change.file.startsWith(path.join(config.root, outDir))
        )
          return;
        revisions.reached(change);
        files.push(change.file);
        clearTimeout(pending);
        pending = setTimeout(() => {
          const batch = files;
          files = [];
          working = working
            .then(async () => {
              const changed = new Set(await revisions.settle());
              await state.changed(batch, (story) => changed.has(rootOf(story)!));
            })
            .catch((error) => server.config.logger.error(`Turbobook: ${error?.stack ?? error}`));
        }, 30);
      };
      // Vite watches the project's folder, and a file elsewhere once a page loaded it. A pattern of
      // stories that reaches outside the folder is watched from where it starts, so a story file
      // that is added there is found too.
      for (const pattern of stories) {
        const start = path.resolve(config.root, pattern.split(/[*?{[]/)[0]);
        if (path.relative(config.root, start).startsWith('..')) server.watcher.add(start);
      }
      // With hot updates switched off Vite does not call `hotUpdate`, so the watcher has to say it.
      const TYPES: Record<string, Change['type']> = {
        add: 'create',
        change: 'update',
        unlink: 'delete',
      };
      if (server.config.server.hmr === false)
        server.watcher.on(
          'all',
          (event, file) => TYPES[event] && onChange?.({ type: TYPES[event], file }),
        );
      closeReports = async () => {
        clearTimeout(pending);
        signal.close();
        state.close();
        await browser?.close();
      };
      // Registered directly, so it runs before Vite's own middlewares and before whatever the host adds.
      server.middlewares.use(middleware);
      if (!server.config.isProduction) server.config.logger.info(`  Turbobook: ${basename()}/`);
      // The link is set up before the server goes on (see the note on NODE_ENV in `link.ts`), and
      // the server does not start without it: a link that fails says why, and so does one whose
      // addons want the same panel, page or tool, which is checked when its server is loaded.
      // A later link that fails keeps the one before.
      const first = await manager;
      await first.server();
    },

    // Vite calls this after it has told its module graph about the file. A listener on the watcher
    // runs before that, and what it then works out can be the state before the change.
    hotUpdate({ type, file }) {
      if (this.environment.name !== 'client') return;
      onChange?.({ type, file });
      // A story file that is gone: a page that has it loaded keeps what it has. Vite would have the
      // page import the file again, which can only fail.
      if (
        type === 'delete' &&
        stories.some((pattern) => path.matchesGlob(path.relative(config.root, file), pattern))
      )
        return [];
    },

    // The dev server is closing (or restarting): stop watching the manager's files, write the reports, close the browser.
    async closeBundle() {
      const closing = manager;
      manager = undefined;
      await Promise.all([
        closeReports?.(),
        closing?.then(
          (linked) => linked.close(),
          () => undefined,
        ),
      ]);
      onChange = closeReports = undefined;
    },
  };
  // A docs page is a story file too: what it holds of the author's own JSX is stories.
  const isDocsPage = (file: string) =>
    stories.some((pattern) => path.matchesGlob(path.relative(config.root, file), pattern));
  return [
    core,
    mdxStories(async () => ({
      modules: docsModules(config.root),
      preview: previewFile(config.root),
      jsxImportSource: (await getRenderer())?.name,
      isDocsPage,
    })),
  ];
}
