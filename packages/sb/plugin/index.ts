// Storybook as a Vite plugin. The user adds `storybook()` to their own `vite.config.ts`; the
// manager is then served by their dev server under `/__storybook/`, and built by their `vite build`.
import { existsSync } from 'node:fs';
import { glob, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { transformWithOxc, type DevEnvironment, type Plugin, type ResolvedConfig, type RunnableDevEnvironment } from 'vite';

import { buildStorybook } from './build.ts';
import { createDevMiddleware } from './dev.ts';
import { CORE_SCHEME } from './modules.ts';
import { bootModule, clientRoutesModule, collectRoutes, serverEntryModule, VIRTUAL, type Route } from './routes.ts';
import { createServerApi } from './server-api.ts';

export type StorybookOptions = {
  /** Globs of story files and hand-written docs pages, from the project root. */
  stories?: string[];
  /** Packages (or local files) that export an addon definition. */
  addons?: string[];
  /** Where the dev server serves Storybook. The static build is served from Vite's own `base`. */
  base?: string;
  outDir?: string;
};

/** The manager's two environments: its browser code, and the server that renders it and runs loaders. */
export const MANAGER = 'sb_manager';
export const SERVER = 'sb_server';
/** The environment that builds the story pages. It is the user's client environment under another name. */
export const PREVIEW = 'sb_preview';

const pkgDir = path.join(import.meta.dirname, '..');
const coreRequire = createRequire(path.join(pkgDir, 'package.json'));
const REACT: Record<string, string> = { react: 'react', 'react-dom': 'react-dom', 'react/jsx-runtime': 'jsx-runtime' };
/** On the server, React is this virtual module: an ES module over the core's CommonJS copy. */
const NODE_REACT = 'sb:node:';
const SOURCE = /\.(m?ts|[jt]sx)$/;
const COMPILED = /(\.(?:m?ts|[jt]sx))\.mjs$/;

/**
 * The static build renders its pages with a second Vite server, which loads the user's config
 * again and so gets its own instance of this plugin. This is how that instance learns its base path.
 */
let renderingFor: string | undefined;

const flatten = async (plugins: unknown): Promise<Plugin[]> => {
  const resolved = await plugins;
  return Array.isArray(resolved) ? (await Promise.all(resolved.map(flatten))).flat() : resolved ? [resolved as Plugin] : [];
};

export function storybook({ stories = ['src/**/*.stories.tsx'], addons = [], base = '/__storybook', outDir = 'storybook-static' }: StorybookOptions = {}): Plugin {
  let config: ResolvedConfig;
  let routes: Promise<Route[]> | undefined;
  let building = false;
  /** The plugins the user's config lists, as opposed to Vite's own. */
  let hostPlugins = new Set<Plugin>();
  const basename = () => (renderingFor ?? (building ? config.base : base)).replace(/\/$/, '');
  const getRoutes = () => (routes ??= collectRoutes(config.root, addons));
  const addonPackages = addons.filter((addon) => !addon.startsWith('.'));

  return {
    name: 'sb',
    enforce: 'pre',

    async config(userConfig, { command, mode }) {
      building = command === 'build' && mode === 'storybook';
      hostPlugins = new Set((await flatten(userConfig.plugins ?? [])).filter((plugin) => plugin && plugin.name !== 'sb'));
      const root = path.resolve(userConfig.root ?? process.cwd());
      const storyFiles = building ? (await Array.fromAsync(glob(stories, { cwd: root }))).filter((file: string) => !file.endsWith('.md')).sort() : [];
      const componentRoutes = building ? (await collectRoutes(root, addons)).filter((route) => route.component) : [];
      return {
        environments: {
          [MANAGER]: {
            consumer: 'client',
            // Everything the manager imports is prebuilt ESM or an addon's source. There are no dependencies to optimize.
            optimizeDeps: { noDiscovery: true, include: [] },
            build: {
              outDir,
              emptyOutDir: true,
              copyPublicDir: false,
              modulePreload: false,
              rolldownOptions: {
                // The pages import these chunks by name, so their exports have to survive.
                preserveEntrySignatures: 'exports-only',
                input: { entry: `${VIRTUAL}entry`, ...Object.fromEntries(componentRoutes.map((route) => [`route-${route.id}`, route.component!])) },
                // React, the router and the UI library stay the separate files the core was published as.
                output: { codeSplitting: { groups: ['react', 'router', 'ui'].map((name) => ({ name, test: new RegExp(`dist/client/chunks/${name}-`) })) } },
              },
            },
          },
          // The story pages are the user's code and get the user's plugins: this is their client build under another name.
          ...(building && {
            [PREVIEW]: {
              consumer: 'client',
              build: {
                outDir,
                emptyOutDir: false,
                modulePreload: false,
                rolldownOptions: { input: Object.fromEntries(storyFiles.map((file: string, i: number) => [`story-${i}`, `${VIRTUAL}story:/${file}`])) },
              },
            },
          }),
          [SERVER]: {
            consumer: 'server',
            // Addon code passes through Vite on the server too, and so do its imports of React. Left
            // external, Node would resolve them from the addon's own location and find the host's React.
            resolve: { noExternal: [...addonPackages, 'react', 'react-dom'] },
          },
        },
        // The story page imports these before Vite's scanner could have seen it.
        optimizeDeps: { include: ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom', 'react-dom/client'] },
        ...(building && {
          builder: {
            buildApp: (builder) =>
              buildStorybook(builder, {
                config,
                routes: getRoutes,
                stories,
                basename: basename(),
                outDir,
                pkgDir,
                environments: { manager: MANAGER, server: SERVER, preview: PREVIEW },
                renderFor: (value) => void (renderingFor = value),
              }),
          },
        }),
      };
    },

    configResolved(resolved) {
      config = resolved;
      // A Vite environment has its own module graph and its own resolution, but not its own plugins:
      // every plugin runs in every environment unless it says otherwise. The manager is a guest, so the
      // host's plugins (Fast Refresh, for one) are told to stay out of the manager's two environments.
      for (const plugin of hostPlugins) {
        const original = plugin.applyToEnvironment;
        plugin.applyToEnvironment = function (environment) {
          if (environment.name === MANAGER || environment.name === SERVER) return false;
          return original ? original.call(this, environment) : true;
        };
      }
    },

    async resolveId(source, importer, options) {
      if (source.startsWith(VIRTUAL)) return `\0${source}`;
      const environment = this.environment.name;
      if (environment !== MANAGER && environment !== SERVER) {
        // The story page's runtime lives in this package, but it renders the user's components:
        // its React is the host app's React, not the one this package depends on for the manager.
        if (importer?.startsWith(path.join(pkgDir, 'src/preview')) && /^react(-dom)?(\/|$)/.test(source)) {
          return this.resolve(source, path.join(config.root, 'index.html'), { ...options, skipSelf: true });
        }
        return;
      }
      const onServer = environment === SERVER;
      // The dev server hands the browser's copy of the core out as files (see `modules.ts`).
      const prebuilt = (name: string) => (onServer || building ? path.join(pkgDir, 'dist', onServer ? 'server' : 'client', `${name}.mjs`) : `${CORE_SCHEME}${name}.mjs`);
      if (source === 'sb/manager') return prebuilt('manager');
      if (source.startsWith('sb/internal/')) return prebuilt(source.slice('sb/internal/'.length));
      // One React for the manager and its addons, whatever the host app has installed.
      if (onServer && /^react(-dom)?(\/|$)/.test(source)) return `\0${NODE_REACT}${source}`;
      if (source in REACT) return prebuilt(REACT[source]);

      // An addon's TypeScript and JSX. The host's settings for these (Fast Refresh, a JSX import
      // source) are part of Vite's shared config, and Vite's own transform applies them in every
      // environment. So the manager compiles its own source, and names the result `.mjs`: the one
      // script extension that neither Vite's transform nor @vitejs/plugin-react's filter picks up.
      if (COMPILED.test(source)) {
        const file = source.replace(/^\/@fs/, '').slice(0, -'.mjs'.length);
        return `${existsSync(file) ? file : path.join(config.root, file)}.mjs`;
      }
      const resolved = await this.resolve(source, importer?.replace(COMPILED, '$1'), { ...options, skipSelf: true });
      return resolved && !resolved.external && SOURCE.test(resolved.id) ? `${resolved.id}.mjs` : resolved;
    },

    async load(id) {
      if (COMPILED.test(id) && (this.environment.name === MANAGER || this.environment.name === SERVER)) {
        const file = id.slice(0, -'.mjs'.length);
        this.addWatchFile(file);
        const { code, map } = await transformWithOxc(await readFile(file, 'utf8'), file, { jsx: { runtime: 'automatic', development: false, refresh: false } });
        return { code, map };
      }
      if (id.startsWith(`\0${NODE_REACT}`)) {
        // Node's own `require`, from the core's location: the React the core depends on, once.
        const specifier = id.slice(NODE_REACT.length + 1);
        const names = Object.keys(coreRequire(specifier)).filter((name) => name !== 'default' && /^[A-Za-z_$][\w$]*$/.test(name));
        return `import { createRequire } from 'node:module';
const m = createRequire(${JSON.stringify(path.join(pkgDir, 'package.json'))})(${JSON.stringify(specifier)});
export default m;
export const { ${names.join(', ')} } = m;`;
      }
      if (!id.startsWith(`\0${VIRTUAL}`)) return;
      const name = id.slice(VIRTUAL.length + 1);
      if (name === 'routes') return clientRoutesModule(await getRoutes());
      // The static build's entry. Each page imports it, and the modules of its own routes next to it.
      if (name === 'entry') return `export { hydrate } from 'sb/internal/client';\nexport { routes } from '${VIRTUAL}routes';\n`;
      if (name.startsWith('boot/')) return bootModule(await getRoutes(), name.slice('boot/'.length).split('+'));
      if (name === 'server') return serverEntryModule(await getRoutes(), basename());
      // The script of a story page: the story file, and the few lines that show one of its stories.
      if (name.startsWith('story:')) return `import * as stories from ${JSON.stringify(name.slice('story:'.length))};\nimport { show } from 'sb/preview';\nshow(stories);\n`;
    },

    configureServer(server) {
      const manager = server.environments[MANAGER] as DevEnvironment;
      const resolver = server.environments.client.pluginContainer;
      const state = createServerApi({
        root: config.root,
        stories,
        routes: getRoutes,
        resolve: async (source, importer) => (await resolver.resolveId(source, importer))?.id,
      });
      const serverEnvironment = server.environments[SERVER] as RunnableDevEnvironment;
      const { middleware, broadcast } = createDevMiddleware(server, { base: basename(), clientDist: path.join(pkgDir, 'dist/client'), api: state.api, heights: state.heights, manager, serverEnvironment });

      // A change from the server: a file was added, removed or edited. Loaders read it again when
      // asked, and every open manager is told to ask.
      let pending: NodeJS.Timeout | undefined;
      let reload = false;
      server.watcher.on('all', (_event, file) => {
        if (file.includes('/node_modules/') || file.startsWith(path.join(config.root, outDir))) return;
        state.invalidate(file);
        // An addon's source changed. Its compiled module has another name (see `resolveId`), so Vite
        // does not connect the two. The server runs the new code on the next request; a browser
        // has to load the manager again, because the manager has no hot module replacement.
        if (serverEnvironment.moduleGraph.getModuleById(`${file}.mjs`)) {
          serverEnvironment.moduleGraph.invalidateAll();
          serverEnvironment.runner.clearCache();
        }
        const compiled = manager.moduleGraph.getModuleById(`${file}.mjs`);
        if (compiled) manager.moduleGraph.invalidateModule(compiled);
        reload ||= Boolean(compiled) || file.startsWith(path.join(pkgDir, 'dist'));
        clearTimeout(pending);
        pending = setTimeout(() => {
          broadcast(reload ? 'reload' : 'invalidate');
          reload = false;
        }, 30);
      });

      // Registered directly, so it runs before Vite's own middlewares and before whatever the host adds.
      server.middlewares.use(middleware);
      if (!server.config.isProduction) server.config.logger.info(`  Storybook: ${basename()}/`);
    },
  };
}
