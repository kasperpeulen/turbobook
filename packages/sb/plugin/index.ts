// Storybook as a Vite plugin. The user adds `storybook()` to their own `vite.config.ts`; the
// manager is then served by their dev server under `/__storybook/`, and built by their `vite build`.
import { existsSync } from 'node:fs';
import { glob } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';

import { buildStorybook } from './build.ts';
import { createDevMiddleware } from './dev.ts';
import { link, type Link } from './link.ts';
import type { Handler } from '../src/manager/server.tsx';
import { addonFile, clientEntryModule, collectRoutes, serverEntryModule, type Route } from './routes.ts';
import { createServerApi } from './server-api.ts';
import { STORY } from './story-page.ts';

export type StorybookOptions = {
  /** Globs of story files and hand-written docs pages, from the project root. */
  stories?: string[];
  /** Packages (or local files) that export an addon definition. */
  addons?: string[];
  /** Where the dev server serves Storybook. The static build is served from Vite's own `base`. */
  base?: string;
  outDir?: string;
};

/** The environment that builds the story pages. It is the user's client environment under another name. */
export const PREVIEW = 'sb_preview';

const pkgDir = path.join(import.meta.dirname, '..');

export function storybook({ stories = ['src/**/*.stories.tsx'], addons = [], base = '/__storybook', outDir = 'storybook-static' }: StorybookOptions = {}): Plugin {
  let config: ResolvedConfig;
  let routes: Promise<Route[]> | undefined;
  let building = false;
  let manager: Promise<Link<Handler>> | undefined;
  const basename = () => (building ? config.base : base).replace(/\/$/, '');
  const getRoutes = () => (routes ??= collectRoutes(config.root, addons));

  /**
   * Links the manager of this project: the core, both halves of every addon and the user's manager
   * file. Nothing of it passes through the user's Vite config, so the manager is not a guest there.
   */
  const linkManager = async (options: { outDir: string; onRelink?: () => void }) => {
    const routes = await getRoutes();
    const managerFile = ['ts', 'tsx', 'js', 'jsx'].map((extension) => path.join(config.root, `.storybook/manager.${extension}`)).find(existsSync);
    return link<Handler>({
      pkgDir,
      // Dev and the static build each have their own, so one can run while the other does.
      workDir: path.join(config.root, 'node_modules/.cache/storybook', building ? 'build' : 'dev'),
      client: clientEntryModule(routes, managerFile),
      server: serverEntryModule(routes, basename()),
      sources: addons.map((addon) => path.dirname(addonFile(config.root, addon))),
      base: basename(),
      ...options,
    });
  };

  return {
    name: 'sb',
    enforce: 'pre',

    async config(userConfig, { command, mode }) {
      building = command === 'build' && mode === 'storybook';
      const root = path.resolve(userConfig.root ?? process.cwd());
      const storyFiles = building ? (await Array.fromAsync(glob(stories, { cwd: root }))).filter((file: string) => !file.endsWith('.md')).sort() : [];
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
                rolldownOptions: { input: Object.fromEntries(storyFiles.map((file: string, i: number) => [`story-${i}`, `${STORY}/${file}`])) },
              },
            },
          },
        }),
        // The story page imports these before Vite's scanner could have seen it.
        optimizeDeps: { include: ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom', 'react-dom/client'] },
        ...(building && {
          builder: {
            buildApp: (builder) =>
              buildStorybook(builder, {
                config,
                link: (outDir) => linkManager({ outDir }),
                routes: getRoutes,
                stories,
                basename: basename(),
                outDir,
                preview: PREVIEW,
              }),
          },
        }),
      };
    },

    configResolved(resolved) {
      config = resolved;
    },

    async resolveId(source, importer, options) {
      if (source.startsWith(STORY)) return `\0${source}`;
      // The story page's runtime lives in this package, but it renders the user's components:
      // its React is the host app's React, not the one this package depends on for the manager.
      if (importer?.startsWith(path.join(pkgDir, 'src/preview')) && /^react(-dom)?(\/|$)/.test(source)) {
        return this.resolve(source, path.join(config.root, 'index.html'), { ...options, skipSelf: true });
      }
    },

    load(id) {
      if (id.startsWith(`\0${STORY}`)) return `import * as stories from ${JSON.stringify(id.slice(STORY.length + 1))};\nimport { show } from 'sb/preview';\nshow(stories);\n`;
    },

    async configureServer(server) {
      const resolver = server.environments.client.pluginContainer;
      const state = createServerApi({
        root: config.root,
        stories,
        routes: getRoutes,
        resolve: async (source, importer) => (await resolver.resolveId(source, importer))?.id,
      });
      // Linked once now, and again whenever a file of the manager's graph changes. The manager has no
      // hot module replacement, so a browser loads the new files by loading the page again.
      const managerDir = path.join(config.root, 'node_modules/.cache/storybook/dev/client');
      manager = linkManager({ outDir: managerDir, onRelink: () => broadcast('reload') });
      const { middleware, broadcast } = createDevMiddleware(server, {
        base: basename(),
        api: state.api,
        heights: state.heights,
        routes: getRoutes,
        manager,
        managerDir,
      });

      // A change from the server: a file was added, removed or edited. Loaders read it again when
      // asked, and every open manager is told to ask.
      let pending: NodeJS.Timeout | undefined;
      server.watcher.on('all', (_event, file) => {
        if (file.includes('/node_modules/') || file.startsWith(path.join(config.root, outDir))) return;
        state.invalidate(file);
        clearTimeout(pending);
        pending = setTimeout(() => broadcast('invalidate'), 30);
      });

      // Registered directly, so it runs before Vite's own middlewares and before whatever the host adds.
      server.middlewares.use(middleware);
      if (!server.config.isProduction) server.config.logger.info(`  Storybook: ${basename()}/`);
      // The link is set up before the server goes on (see the note on NODE_ENV in `link.ts`). It
      // bundles in the background; the first page waits for it.
      await manager.catch((error) => server.config.logger.error(`Storybook: the manager could not be linked.\n${error?.stack ?? error}`));
    },

    // The dev server is closing (or restarting): stop watching the manager's files.
    async closeBundle() {
      const closing = manager;
      manager = undefined;
      await (await closing?.catch(() => undefined))?.close();
    },
  };
}
