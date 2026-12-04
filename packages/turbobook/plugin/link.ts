// Links the manager. The core, both halves of every addon and the user's manager file are one
// module graph, so an addon is plain imports: the bundler gives it the core's React, drops what
// nobody imports and puts every lazily imported module in a chunk of its own.
//
// It is a Vite app build with a config of its own: the user's installed Vite, none of the user's
// config. Two environments are built from that one config: the files the browser loads, and the
// module the server renders pages with. Dev and the static build run the same link; dev runs it
// again when a source file changes.
//
// What is linked (the two entries) is given to this file. How it is linked is all that is here.
import { mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {
  createBuilder,
  normalizePath,
  type Manifest,
  type ManifestChunk,
  type Rolldown,
  type ViteBuilder,
} from 'vite';

import type { Assets } from '../src/manager/context.tsx';

type Options<Exported, Server> = {
  /** The Turbobook package: the root of the link, and where its React is resolved from. */
  pkgDir: string;
  /** Where the generated entries and the server's module go. */
  workDir: string;
  /** Where the browser's files go. */
  outDir: string;
  /** The source of the browser's entry module, and of the server's. */
  client: string;
  server: string;
  /** Folders whose source uses the core's Tailwind classes: the addons. */
  sources: string[];
  /** The URL the browser's files are served at, without a trailing slash. */
  base: string;
  /** Makes the server of a link from what its server module exports. It is called once per link. */
  start: (exported: Exported) => Server;
  /** Dev: link again when a file of the graph changes, and call this after each of those links. */
  onRelink?: () => void;
};

// Node keeps every module it has imported for as long as the process lives, and a dev server that
// restarts links again in the same process. So each link's server module is imported under a
// number of its own, counted here and not per link.
let imports = 0;

/** The link that watches a folder in this process, by its folder: how it is closed. */
const watching = new Map<string, () => Promise<void>>();

const raise = (message: string): never => {
  throw new Error(message);
};

const writeIfChanged = async (file: string, content: string) => {
  if ((await readFile(file, 'utf8').catch(() => null)) !== content) await writeFile(file, content);
};

export async function link<Exported, Server>({
  pkgDir,
  workDir,
  outDir,
  client,
  server,
  sources,
  base,
  start,
  onRelink,
}: Options<Exported, Server>) {
  // One link writes a folder at a time. Vite starts a server again by making the new one before it
  // closes the old one, so the old link is closed here, before this one empties its folders: a change
  // that starts Vite again (an addon's endpoints) is also one the old link would link again.
  await watching.get(workDir)?.();
  const styles = path.join(pkgDir, 'src/manager/styles.css');
  await mkdir(workDir, { recursive: true });
  // A story file stands next to the component it shows, and what it is styled with is not the product's.
  // The core's own folder holds the manager and the built-in addons.
  const stories = [path.join(pkgDir, 'src'), ...sources].map(
    (dir) => `@source not ${JSON.stringify(path.join(dir, '**/*.stories.*'))};`,
  );
  await writeIfChanged(
    path.join(workDir, 'client.css'),
    [
      `@import ${JSON.stringify(styles)};`,
      ...sources.map((dir) => `@source ${JSON.stringify(dir)};`),
      ...stories,
    ].join('\n'),
  );
  await writeIfChanged(path.join(workDir, 'client.js'), `import './client.css';\n${client}`);
  await writeIfChanged(path.join(workDir, 'server.js'), server);

  // The files of an earlier run go once, here. A link never empties a folder itself: a page that
  // was served a moment before a link still finds its files, and so does a page after a link that failed.
  const serverDir = path.join(workDir, 'server');
  await Promise.all([outDir, serverDir].map((dir) => rm(dir, { recursive: true, force: true })));

  // Code from packages is kept apart from Turbobook's own, because it changes less often. A file's
  // name only changes when its content does. For the browser that is React, the router, and the rest
  // that at least two pages share: a new version of Turbobook that keeps its React does not make a
  // browser download React again. For the server it is one file, which Node imports once, so each
  // further link costs the memory of Turbobook's own code only.
  // The generated entries are in a `node_modules` folder too, and they are not a package.
  const generated = normalizePath(await realpath(workDir));
  const packages = {
    name: 'packages',
    test: (id: string) => id.includes('/node_modules/') && !id.startsWith(generated),
  };
  const reactChunk = {
    name: 'react',
    test: /\/node_modules\/(react|react-dom|scheduler)\//,
    priority: 2,
  };
  const router = {
    name: 'router',
    test: /\/node_modules\/(@tanstack|seroval|seroval-plugins|tiny-invariant|tiny-warning|isbot|cookie-es|use-sync-external-store)\//,
    priority: 1,
  };

  // Vite reads NODE_ENV when it resolves a config, to decide whether this is a production build.
  // A dev server has set it to "development" for the whole process, and the manager is a finished
  // product in dev too. So it is "production" for as long as Vite reads it, and no longer.
  const nodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  let builder: ViteBuilder;
  try {
    builder = await createBuilder({
      configFile: false,
      envDir: false,
      root: pkgDir,
      // Relative, so the files work wherever they are served from.
      base: './',
      publicDir: false,
      logLevel: 'warn',
      // Vite fills this in when it bundles, which is after NODE_ENV has been put back.
      define: { 'process.env.NODE_ENV': '"production"' },
      // One React and one Turbobook for everything in the graph, wherever an addon lives and whatever
      // the host app has installed: both are found from this package, Turbobook through its own `exports`.
      resolve: { dedupe: ['react', 'react-dom', 'turbobook'] },
      // Nor does a file's place on disk decide how it is compiled: not the tsconfig next to it, not a PostCSS config above it.
      tsconfig: path.join(pkgDir, 'tsconfig.link.json'),
      css: { postcss: {} },
      // React Compiler memoises the manager's components and hooks, so none of them does it by hand. It
      // is the Rust port (`oxc-transform-react`): `@vitejs/plugin-react` calls it experimental, and it
      // is what the product owner chose. The way back is the Babel preset, `reactCompilerPreset`.
      // It leaves what is in a `node_modules` folder alone: the manager is compiled because this package is
      // linked from the workspace. Installed from a registry, its folder would have to be included by name.
      plugins: [
        react({
          compiler: { reportDiagnostics: process.env.DEBUG?.includes('turbobook') ?? false },
        }),
        tailwindcss(),
      ],
      build: {
        emptyOutDir: false,
        target: 'esnext',
        // Sizes are Turbobook's to watch, not something to report to the user on every link.
        reportCompressedSize: false,
        chunkSizeWarningLimit: Infinity,
        watch: onRelink ? {} : null,
        // "use client" means nothing here: each environment is one graph that runs in one place.
        rolldownOptions: {
          onLog: (level, log, handler) => {
            if (log.code !== 'MODULE_LEVEL_DIRECTIVE') handler(level, log);
          },
        },
      },
      environments: {
        client: {
          build: {
            outDir,
            // In dev, so that an error in a panel points at its source.
            sourcemap: Boolean(onRelink),
            // The page lists what it needs itself (see `assets`), and all CSS is one file that the page links.
            modulePreload: false,
            cssCodeSplit: false,
            rolldownOptions: {
              input: path.join(workDir, 'client.js'),
              output: {
                codeSplitting: { groups: [reactChunk, router, { ...packages, minShareCount: 2 }] },
              },
            },
          },
        },
        ssr: {
          // Nothing is left for Node to find at run time: its React is the one in this graph too.
          resolve: { noExternal: true },
          build: {
            outDir: serverDir,
            rolldownOptions: {
              input: path.join(workDir, 'server.js'),
              output: {
                entryFileNames: 'server.mjs',
                chunkFileNames: '[name]-[hash].mjs',
                codeSplitting: { groups: [packages] },
              },
            },
          },
        },
      },
    });
  } finally {
    if (nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = nodeEnv;
  }

  type Linked = { manifest: Manifest; server: Server };
  const load = async (): Promise<Linked> => ({
    // Vite keeps the manifest of the last build on the environment, so it is not written to a file and read back.
    manifest:
      builder.environments.client.manifest ??
      raise('The manager was built without a manifest. Turbobook needs Vite 8.4 or later.'),
    server: start(
      (await import(`${pathToFileURL(path.join(serverDir, 'server.mjs')).href}?link=${imports++}`))
        .default,
    ),
  });

  const built: unknown[] = [];
  for (const environment of [builder.environments.client, builder.environments.ssr])
    built.push(await builder.build(environment));

  let linked: Promise<Linked>;
  let close = async () => {};
  let closed = false;
  if (onRelink) {
    // Each environment has its own watcher. A link is done when none of them is building.
    const watchers = built as Rolldown.RolldownWatcher[];
    const building = new Set(watchers);
    let pending = Promise.withResolvers<Linked>();
    let latest: Promise<Linked> | undefined;
    let failure: unknown;
    linked = pending.promise;
    for (const watcher of watchers) {
      watcher.on('event', (event) => {
        if (event.code === 'START') {
          // A page that is asked for while a link runs waits for it.
          if (building.size === 0) linked = (pending = Promise.withResolvers<Linked>()).promise;
          building.add(watcher);
        }
        if (event.code === 'ERROR') failure = event.error;
        if (event.code !== 'END') return;
        building.delete(watcher);
        if (building.size > 0) return;
        const failed = failure;
        failure = undefined;
        // A link is loaded before it counts. Loading its server module can fail where bundling did
        // not: two addons that want the same panel, page or tool (`linkAddons`).
        const next = failed === undefined ? load() : Promise.reject(failed);
        const settled = pending;
        next.then(
          () => {
            latest = next;
            settled.resolve(next);
            onRelink();
          },
          (error) => {
            if (latest) {
              // A link that fails changes nothing: the last link that worked stays. Vite has printed
              // why a bundle failed; a module that failed to load says it here. A link of a server
              // that closed meanwhile is nobody's: Vite starts again on a change to its config, and
              // the new server's link takes the folder over.
              if (failed === undefined && !closed)
                console.error(
                  `Turbobook: the manager was linked again, and that link cannot be used. The one before stays.\n${error?.stack ?? error}`,
                );
              settled.resolve(latest);
            } else {
              // There is no link yet. The page that asks for one shows the error.
              settled.promise.catch(() => {});
              settled.reject(error);
            }
          },
        );
      });
    }
    close = async () => {
      closed = true;
      if (watching.get(workDir) === close) watching.delete(workDir);
      await Promise.all(watchers.map((watcher) => watcher.close()));
    };
    watching.set(workDir, close);
  } else {
    linked = load();
  }

  /**
   * What a page needs before it can run, known before the browser asks: the entry with everything
   * it imports, the stylesheet and the fonts. Reading them from the build's manifest is Vite's
   * documented way to link a built client from a server-rendered page.
   */
  async function assets(): Promise<Assets> {
    const { manifest } = await linked;
    const chunks = Object.values(manifest);
    const url = (file: string) => `${base}/${file}`;
    const entry = chunks.find((chunk) => chunk.isEntry)!;
    const seen = new Set<ManifestChunk>();
    const visit = (chunk: ManifestChunk | undefined) => {
      if (!chunk || seen.has(chunk)) return;
      seen.add(chunk);
      chunk.imports?.forEach((key) => visit(manifest[key]));
    };
    visit(entry);
    seen.delete(entry);
    return {
      entry: url(entry.file),
      modules: [...seen].map((chunk) => url(chunk.file)),
      styles: chunks.filter((chunk) => chunk.file.endsWith('.css')).map((chunk) => url(chunk.file)),
      // Preloaded, because a font that arrives after the first paint is not swapped in.
      fonts: chunks
        .filter((chunk) => chunk.file.endsWith('.woff2'))
        .map((chunk) => url(chunk.file)),
    };
  }

  return {
    assets,
    /** The server of the latest link. Waits for a link that is running. */
    server: async () => (await linked).server,
    close: () => close(),
  };
}

export type Link<Server> = Awaited<ReturnType<typeof link<unknown, Server>>>;
