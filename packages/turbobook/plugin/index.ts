/// <reference types="vitest/config" />
// Turbobook as a Vite plugin. The user adds `turbobook()` to their own `vite.config.ts`; the
// manager is then served by their dev server under `/__turbobook/`, and built by their `vite build`.
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { glob, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { normalizePath, searchForWorkspaceRoot, type Plugin, type ResolvedConfig } from 'vite';

import type { Host, Server } from '../src/manager/server.tsx';
import { createApp, type App } from '../src/server/app.ts';
import { isTest, type TurbobookOptions } from '../src/shared/contracts.ts';
import type { ServerApi } from '../src/shared/server-api.ts';
import { clientEntryModule, collectAddons, serverEntryModule, type Addons } from './addons.ts';
import { buildTurbobook } from './build.ts';
import { BUILT_IN } from './builtin.ts';
import { createDevMiddleware } from './dev.ts';
import { link, type Link } from './link.ts';
import { docsModules, managerFileOf, mdxStories } from './mdx.ts';
import { definePreviewSource, findRenderer, type ProjectRenderer } from './renderer.ts';
import { createRevisions, projectSeed, type Change } from './revisions.ts';
import { createServerApi } from './server-api.ts';
import { createSignal } from './signal.ts';
import type { StoryEntry } from './story-index.ts';
import { createStoryPages, entryId, loadEntry, storyPageBundle } from './story-page.ts';
import { HOST, NAME, NOT_A_TEST_PAGE, storiesProject } from './vitest/project.ts';
import { createRunner } from './vitest/runner.ts';

export type { Addon, Tool, TurbobookOptions } from '../src/shared/contracts.ts';
export type { Renderer } from './renderer.ts';
export { PAGE_SCRIPT } from './story-page.ts';

/** Where a dev server that listens says where it is, from the project's root: `{ url, pid }`. */
export const RECORD = 'node_modules/.cache/turbobook/server.json';

/** The environment that builds the story pages. It is the user's client environment under another name. */
export const PREVIEW = 'turbobook_preview';

const pkgDir = path.join(import.meta.dirname, '..');
const isOwn = (id?: string) => id?.startsWith(`${normalizePath(pkgDir)}/`);
/** Whether a project has this package installed, and not as a link: Vite then takes it for a dependency. */
const installed = normalizePath(pkgDir).includes('/node_modules/');
/** The configs each Vitest was given a project of stories for. */
const given = new WeakMap<object, Set<string>>();

const previewFile = (root: string) =>
  ['ts', 'tsx', 'js', 'jsx']
    .map((extension) => path.join(root, `.turbobook/preview.${extension}`))
    .find(existsSync);

export function turbobook({
  stories = ['src/**/*.{stories,docs}.{ts,tsx,js,jsx}', 'src/**/*.mdx'],
  addons = [],
  base = '/__turbobook',
  outDir = 'turbobook-static',
  run = true,
  screenshots = false,
  storySorts = [],
}: TurbobookOptions = {}): Plugin[] {
  let config: ResolvedConfig;
  /** `vitest` on a command line, or an editor's: this plugin is then in one of Vitest's own servers. */
  let underVitest = false;
  let found: Addons | undefined;
  let renderer: Promise<ProjectRenderer | undefined> | undefined;
  let building = false;
  let manager: Promise<Link<Server>> | undefined;
  /** What the dev server does with a change to a file, and what it has to end when it closes. */
  let onChange: ((change: Change) => void) | undefined;
  let closeReports: (() => Promise<void>) | undefined;
  /** The dev server's reads, for the modules of the story pages. */
  let api: ServerApi | undefined;
  /** The API of the dev server, in this process: for a program that started the server itself (`turbobook/node`). */
  let app: App | undefined;
  /** The folder the dev server links its manager into, its own. */
  let devDir: string | undefined;
  /**
   * Under Vitest: reads a story file again. Nothing watches the files there (the runner says which
   * changed, and Vitest compiles those again), so the list of stories is read again with the file:
   * a story file that is new, or a story that is new in a file, is a test the run has.
   */
  let readAgain: ((file: string) => void) | undefined;
  /**
   * Under Vitest, a run of every story: the runner of the dev server and the static build
   * (`vitest/runner-process.ts`). It needs what every story reports, also of a story that is not a
   * test (`!test`) and of the pieces of a docs page that are stories. On a command line those are
   * left out, as in Storybook.
   */
  const everyStory = process.env.TURBOBOOK_EVERY_STORY === '1';
  /** The files that are test files under Vitest: story files, and with every story also docs pages. Read from the name alone. */
  const testFiles = everyStory ? stories : stories.filter((pattern) => !pattern.endsWith('.mdx'));
  const isTestFile = (file: string) =>
    testFiles.some((pattern) => path.matchesGlob(path.relative(config.root, file), pattern));
  /** The stories of such a file. */
  const storiesIn = async (file: string) =>
    !isTestFile(file) || !api
      ? []
      : [...(await api.index()).entries.values()].filter(
          (entry): entry is StoryEntry =>
            entry.type === 'story' && path.join(config.root, entry.importPath) === file,
        );
  const concurrency = typeof run === 'object' ? run.concurrency : undefined;
  /** Tags every story starts with, after Storybook's own: with `screenshots`, every story is compared with its picture. */
  const projectTags = screenshots ? ['screenshot'] : [];
  // Under Vitest the story pages are at the root of its server: a page of a story reads its base from its own URL, and so does a story in Vitest's page.
  const basename = () => (underVitest ? '' : building ? config.base : base).replace(/\/$/, '');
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
  }: Pick<Host, 'request' | 'live'> & {
    workDir: string;
    outDir: string;
    onRelink?: () => void;
  }) => {
    const found = getAddons();
    const managerFile = managerFileOf(config.root);
    const manager = managerFile
      ? { file: managerFile, name: Object.values(docsModules(config.root).components)[0] }
      : undefined;
    const linked: Link<Server> = await link({
      pkgDir,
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

  /** Ends what the dev server started: the manager's link and its folder, the reports, the runner. */
  const endServer = async () => {
    const closing = manager;
    const dir = devDir;
    manager = devDir = undefined;
    await Promise.all([
      closeReports?.(),
      closing?.then(
        (linked) => linked.close(),
        () => undefined,
      ),
    ]);
    // What this server linked is nobody's now.
    if (dir) await rm(dir, { recursive: true, force: true });
    onChange = closeReports = undefined;
  };

  const core: Plugin = {
    name: 'turbobook',
    enforce: 'pre',

    async config(userConfig, { command, mode }) {
      building = command === 'build' && mode === 'turbobook';
      const root = path.resolve(userConfig.root ?? process.cwd());
      // A project may still name its entries the way Vite 7 did (`build.rollupOptions`), which Vite 8 honours.
      const before = userConfig.build as { rollupOptions?: { input?: unknown } } | undefined;
      const leftToVite =
        !userConfig.optimizeDeps?.entries &&
        !userConfig.build?.rolldownOptions?.input &&
        !before?.rollupOptions?.input;
      const storyFiles = building
        ? (await Array.fromAsync(glob(stories, { cwd: root, withFileTypes: true })))
            .filter((entry) => entry.isFile())
            .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)))
            .sort()
        : [];
      // Turbobook is at work: the dev server or its own build, not the app's own build.
      const active = command === 'serve' || building;
      if (active) getAddons();
      const preview = previewFile(root);
      // What the JSX of a docs page is compiled to import, which Vite's scanner does not see: it reads no MDX.
      const renderer =
        installed && preview && definePreviewSource(preview, await readFile(preview, 'utf8'));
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
            ...(renderer && !renderer.startsWith('.') ? [`${renderer}/jsx-runtime`] : []),
          ],
          // One copy of the core: the page's script loads it file by file, so a renderer that Vite bundles imports those files.
          exclude: ['turbobook'],
        },
        ...(command === 'serve' && {
          server: {
            // A project can have this package as a link, outside the folders Vite serves files from by
            // itself. A list the project gives is the project's.
            ...(!userConfig.server?.fs?.allow && {
              fs: { allow: [searchForWorkspaceRoot(root), searchForWorkspaceRoot(pkgDir)] },
            }),
            // The dev server watches the project's folder, and the static build is written into it. Vite
            // leaves out its own `build.outDir`, which in dev is not this one: a build next to a running
            // dev server made it load every open page again, once per page the build wrote.
            // (`watch: null` is a user who switched watching off, and stays that.)
            ...(userConfig.server?.watch !== null && {
              watch: {
                ignored: [
                  (file: string) =>
                    `${normalizePath(file)}/`.startsWith(
                      `${normalizePath(path.resolve(root, outDir))}/`,
                    ),
                ],
              },
            }),
          },
        }),
        ...(building && {
          builder: {
            buildApp: (builder) =>
              buildTurbobook(builder, {
                config,
                // Dev and the static build each have their own folder, so one can run while the other does.
                link: (outDir, request) =>
                  linkManager({
                    workDir: path.join(config.root, 'node_modules/.cache/turbobook/build'),
                    outDir,
                    request,
                    live: false,
                  }),
                addons: getAddons(),
                previewFile: previewFile(root),
                renderer: getRenderer,
                stories,
                basename: basename(),
                outDir,
                preview: PREVIEW,
                run: run ? { concurrency } : false,
                tags: projectTags,
                storySorts,
              }),
          },
        }),
      };
    },

    configResolved(resolved) {
      config = resolved;
      underVitest = resolved.plugins.some(
        (plugin) => plugin.name === 'vitest' || plugin.name.startsWith('vitest:'),
      );
    },

    async resolveId(source, importer, options) {
      const entry = entryId(basename(), source);
      if (entry || !installed) return entry;
      // Vite adds a version to the address of some imports of a file in `node_modules` and not of
      // others, and each address is a copy: a page with its script twice runs every story twice.
      if (!source.includes('turbobook') && !isOwn(importer)) return;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      return resolved && isOwn(resolved.id)
        ? { ...resolved, id: resolved.id.replace(/\?v=\w+$/, '') }
        : resolved;
    },

    async load(id) {
      // Under Vitest a story file itself is its stories' tests, and `?story` is its code (see `turbobook:vitest`).
      if (api)
        return loadEntry(api, id, (importPath) =>
          underVitest ? `${importPath}?story` : importPath,
        );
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

      // A run someone asks for (the test widget, watch mode, an agent) goes through Vitest, compiled
      // in this server's mode. Under Vitest itself this plugin runs nothing.
      const runner =
        run && !underVitest
          ? createRunner({
              root: config.root,
              configFile: config.configFile,
              mode: config.mode,
              concurrency,
              stories: async () =>
                [...(await state.api.index()).entries.values()].filter(
                  (entry) => entry.type === 'story',
                ),
            })
          : undefined;

      /** The files that changed and are not worked out yet, and the work under way. */
      let files: string[] = [];
      let pending: NodeJS.Timeout | undefined;
      let working: Promise<unknown> = Promise.resolve();
      const state = createServerApi({
        tags: projectTags,
        storySorts,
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
        run: runner?.run,
        // A file that was just written, and that the watcher has not told of yet: told now, and
        // worked out before the run that names it is asked for.
        async refresh(paths) {
          for (const file of paths.filter((file) => existsSync(file))) {
            const modules = client.moduleGraph.getModulesByFile(file);
            for (const module of modules ?? []) client.moduleGraph.invalidateModule(module);
            onChange?.({ type: modules ? 'update' : 'create', file });
          }
          while (files.length > 0) await delay(10);
          await working;
        },
        reportsFile: path.join(config.root, 'node_modules/.cache/turbobook/reports.json'),
        live: true,
      });
      api = state.api;
      if (underVitest) {
        // Under Vitest the story files are its tests (`turbobook:vitest`): no manager, and no runner of
        // its own. A story page it serves all the same: a story that shows another story in a frame
        // (the manager's own) needs one.
        readAgain = state.forget;
        const pages = createStoryPages(server, basename(), state.api);
        server.middlewares.use((req, res, next) => {
          const pathname = new URL(req.url ?? '', 'http://localhost').pathname;
          if (!pathname.startsWith(`${basename()}/preview/`)) return next();
          void pages(pathname.slice(basename().length), req, res, next);
        });
        return;
      }
      // The API runs here, in this process: the core's endpoints and those of the addons, which
      // `vite.config.ts` imported. A change to one is a change to the config, and Vite starts again.
      const endpoints = (app = createApp(getAddons().apis, state.answering));
      // Linked when it is first needed, and again whenever a file of the manager's graph changes. The
      // manager has no hot module replacement, so a browser loads the new files by loading the page again.
      // Each server links into a folder of its own: Vite starts a server again by making the new one
      // before it closes the old one, and keeps the old one when the new one cannot start.
      const workDir = (devDir = path.join(
        config.root,
        'node_modules/.cache/turbobook/dev',
        signal.epoch,
      ));
      const managerDir = path.join(workDir, 'client');
      const linking = () =>
        (manager ??= linkManager({
          workDir,
          outDir: managerDir,
          request: (path, init) => endpoints.request(path, init),
          live: { epoch: signal.epoch, at: signal.at },
          onRelink: () => signal.bump('link'),
        }));
      const middleware = createDevMiddleware(server, {
        base: basename(),
        api: state.api,
        app: endpoints,
        signal,
        manager: linking,
        managerDir,
      });

      // A change to a file. Which revisions are other ones now, and who has to hear, is worked out
      // for a batch at a time, a moment later.
      onChange = (change) => {
        if (
          change.file.includes('/node_modules/') ||
          change.file.startsWith(path.join(config.root, outDir))
        )
          return;
        revisions.reached(change);
        runner?.touched(change.file);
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
        await runner?.close();
      };
      // Registered directly, so it runs before Vite's own middlewares and before whatever the host adds.
      server.middlewares.use(middleware);
      // A server that listens is one to attach to: it says where it is, for a command line or a
      // program of this project (`turbobook/node`), as long as it listens and watches the files.
      // One that does not watch answers with what the files were when it started.
      const http = server.httpServer;
      if (http && server.config.server.watch !== null) {
        const record = path.join(config.root, RECORD);
        // This server's own mark: a server that Vite starts again in the same process is another one.
        const mark = randomUUID();
        const own = () =>
          readFile(record, 'utf8')
            .then((text) => (JSON.parse(text) as { mark?: string }).mark === mark)
            .catch(() => false);
        const said = (error: unknown) =>
          server.config.logger.warn(
            `Turbobook: ${RECORD} could not be written or removed. ${(error as Error)?.message ?? error}`,
          );
        http.once('listening', () => {
          const local = server.resolvedUrls?.local[0];
          if (!local) return;
          const url = new URL(`${basename()}/`, local).href.replace(/\/$/, '');
          const written = `${record}.${mark}`;
          // Whole or not at all: a command line that reads it while it is written finds the one before.
          mkdir(path.dirname(record), { recursive: true })
            .then(() => writeFile(written, JSON.stringify({ url, pid: process.pid, mark })))
            .then(() => rename(written, record))
            .catch(said);
        });
        http.once('close', () =>
          own()
            .then((mine) => (mine ? rm(record, { force: true }) : undefined))
            .catch(said),
        );
      }
      if (!server.config.isProduction && http)
        server.config.logger.info(`  Turbobook: ${basename()}/`);
      // A server that listens serves pages: its manager is linked before it goes on (see the note on
      // NODE_ENV in `link.ts`), and it does not start without one: a link that fails says why, and so
      // does one whose addons want the same panel, page or tool, which is checked when its server is
      // loaded. A later link that fails keeps the one before. A server that neither listens nor
      // watches is a program that asks its API (`turbobook/node`): it links one only if a page is asked for.
      if (http || server.config.server.watch !== null) {
        // A server that does not start leaves nothing behind: Vite keeps the one before, which has a
        // link and a folder of its own.
        await linking()
          .then((linked) => linked.server())
          .catch(async (error) => {
            await endServer();
            throw error;
          });
      }
    },

    /** For a program that started this server itself: the API, in this process, without a request over the network. */
    api: {
      request: (path: string, init?: RequestInit) => {
        if (!app) throw new Error('The API is there once the server has been created.');
        return app.request(path, init);
      },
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

    // The dev server has closed, or is restarting: stop watching the manager's files, write the reports, end the runner.
    // (Not `closeBundle`: Vite also calls that one after every build, and once per environment of a server.)
    async closeServer({ reason }) {
      // Vite closes a dev server on SIGTERM and at the end of its input, without a word: this is that
      // word. A log that ends without it, and without an error, is of a server that was killed
      // (SIGKILL), which nothing can write down. Not in middleware mode: there the program that
      // started Vite (the command line, the Node SDK) owns the output and the signals.
      if (!underVitest && !config.server.middlewareMode && reason === 'close')
        config.logger.info(`Turbobook: the dev server stopped at ${new Date().toISOString()}.`, {
          timestamp: true,
        });
      await endServer();
    },
  };
  /**
   * What only `vitest` on a command line uses. Vitest reads the project's Vite config, finds this
   * plugin in it, and is given a project for the stories: there is no Vitest config to write.
   * A test of that project calls the story's own run, in Vitest's page (`vitest/host.ts`).
   */
  const vitest: Plugin = {
    name: 'turbobook:vitest',
    enforce: 'pre',

    // The project that runs the stories is the one named `turbobook`, or `<project>:turbobook` in a
    // workspace of several. What only this plugin knows is filled in here, in place: what the
    // config it extends says about other tests (`include`, `setupFiles`) is not for this one.
    // Before any other plugin's: what a plugin adds to it is for every test of the app.
    config: {
      order: 'pre',
      handler(userConfig) {
        const test = userConfig.test;
        const name = typeof test?.name === 'object' ? test.name.label : test?.name;
        if (!test || !(name === NAME || name?.endsWith(`:${NAME}`))) return;
        test.include = testFiles;
        test.setupFiles = [];
        // The runs of the dev server and the build (every story) look at what a story reports, and make no pictures: those are a command line's.
        test.provide = {
          ...test.provide,
          turbobook: {
            pictures:
              everyStory || !screenshots
                ? []
                : typeof screenshots === 'object'
                  ? screenshots.platforms
                  : ['linux'],
          },
        };
      },
    },

    // A config that does not list that project itself is given it, once for every config that has
    // this plugin: two projects of one config share it. A browser project is there once per
    // browser, as `turbobook (chromium)`.
    async configureVitest({ vitest, project, injectTestProjects }) {
      const isStories = (name: string) => (
        (name = name.replace(/ \(.*\)$/, '')),
        name === NAME || name.endsWith(`:${NAME}`)
      );
      if (isStories(project.name)) return;
      const from = project.vite.config.configFile || project.config.root;
      const done = given.getOrInsertComputed(vitest, () => new Set());
      if (
        done.has(from) ||
        vitest.projects.some(
          (other) => isStories(other.name) && other.config.root === project.config.root,
        )
      )
        return;
      done.add(from);
      const name = project.name.replace(/ \(.*\)$/, '');
      const own = name ? `${name}:${NAME}` : NAME;
      const stories = await storiesProject();
      // It extends the config this plugin is in, which need not be the root's: a workspace lists its apps as projects.
      await injectTestProjects({
        ...stories,
        extends: project.vite.config.configFile || true,
        root: project.config.root,
        test: { ...stories.test, name: own },
      });
    },

    // Whatever a module imports from a story file is the file's code, not its tests: only Vitest's
    // test page asks for the file by itself. Known by the file's name: the index resolves imports
    // through this hook while it is made, so asking it here would wait for itself.
    async resolveId(source, importer, options) {
      if (!underVitest || !importer || source.includes('?')) return;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (resolved && isTestFile(resolved.id)) return { ...resolved, id: `${resolved.id}?story` };
    },

    // Under Vitest a story file is a test file: its own code, and one test per story that calls the
    // story's `run`, added at its end. Only Vitest's test page asks for the file by itself, so only
    // there is it a test file: a story file that imports another gets that one as it is (`resolveId`).
    // This plugin comes after the MDX plugin (see the list at the end): a docs page is a module only once that made it one.
    transform: {
      async handler(code, id) {
        if (!underVitest) return;
        // A font that a page may leave out (`font-display: optional`) is there or not by chance, and a
        // picture of a story would draw its text either way. Under Vitest such a font is waited for:
        // in its own page and in a story page it serves, in a frame of a story.
        if (/\.css($|\?)/.test(id))
          return code.includes('font-display')
            ? { code: code.replace(/font-display:\s*optional/g, 'font-display: block'), map: null }
            : undefined;
        if (!api || id.includes('?')) return;
        if (!isTestFile(id)) return;
        readAgain?.(id);
        // A story that is not a test (`!test`, or a piece of a docs page) runs only when every story does, and passes whatever it reports.
        const here = (await storiesIn(id)).filter((story) => everyStory || isTest(story));
        // A docs page of words alone, or a file whose stories all say `!test`: to Vitest a file without a test is a mistake.
        if (here.length === 0)
          return {
            code: `${code}\nimport { test as __turbobookTest } from 'vitest';\n__turbobookTest.skip('No story here is a test', () => {});\n`,
            map: null,
          };
        // With `screenshots` every story starts with the tag, so `!screenshot` takes it away.
        const shot = (story: StoryEntry) => story.tags.includes('screenshot');
        const js = JSON.stringify;
        const tests = here.map(
          (story) =>
            `__turbobookTest(${js(story.exportName)}, (context) => __turbobookRun(${story.exportName}, ${js({ id: story.id, name: story.name, test: isTest(story), screenshot: shot(story) })}, context));`,
        );
        // Added after the code, so every line of the author's file stays where it was.
        return {
          code: `${code}\nimport { test as __turbobookTest } from 'vitest';\nimport { runStory as __turbobookRun } from ${js(`/@fs${HOST}`)};\n${tests.join('\n')}\n`,
          map: null,
        };
      },
    },

    // Vitest's server rewrites every dynamic import to a call of a global of its test page. A story
    // page it serves is not that page, so it gets what Vitest gives a worker.
    transformIndexHtml(_html, { path: url }) {
      if (!underVitest || !url.includes('/preview/')) return;
      return [{ tag: 'script', injectTo: 'head-prepend', children: NOT_A_TEST_PAGE }];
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
    vitest,
  ];
}
