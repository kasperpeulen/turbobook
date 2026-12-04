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
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { createBuilder, normalizePath, type Manifest, type ManifestChunk, type Rolldown, type ViteBuilder } from 'vite';

import type { Assets } from '../src/manager/server.tsx';

type Options = {
  /** The Storybook package: the root of the link, and where its React is resolved from. */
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
  /** Dev: link again when a file of the graph changes, and call this after each of those links. */
  onRelink?: () => void;
};


const writeIfChanged = async (file: string, content: string) => {
  if ((await readFile(file, 'utf8').catch(() => null)) !== content) await writeFile(file, content);
};

export async function link<Server>({ pkgDir, workDir, outDir, client, server, sources, base, onRelink }: Options) {
  const styles = path.join(pkgDir, 'src/manager/styles.css');
  await mkdir(workDir, { recursive: true });
  await writeIfChanged(path.join(workDir, 'client.css'), [`@import ${JSON.stringify(styles)};`, ...sources.map((dir) => `@source ${JSON.stringify(dir)};`)].join('\n'));
  await writeIfChanged(path.join(workDir, 'client.js'), `import './client.css';\n${client}`);
  await writeIfChanged(path.join(workDir, 'server.js'), server);

  // Code from packages is kept apart from Storybook's own: React, the router, and the rest that at
  // least two pages share (the UI library). A file's name carries a hash of its content, so a new
  // version of Storybook that keeps its React does not make a browser download React again.
  // The bundler names a module by its real path, and a `node_modules` folder is often a link.
  const own = await Promise.all([pkgDir, workDir, ...sources].map((dir) => realpath(dir)));
  const fromPackage = (id: string) => /[\\/]node_modules[\\/]/.test(id.slice(own.find((dir) => id.startsWith(dir + path.sep))?.length ?? 0));
  const groups = [
    { name: 'react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 2 },
    { name: 'router', test: /[\\/]node_modules[\\/](react-router|cookie|set-cookie-parser)[\\/]/, priority: 1 },
    { name: 'ui', test: fromPackage, minShareCount: 2 },
  ];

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
      resolve: {
        alias: { 'sb/manager': path.join(pkgDir, 'src/manager/api.ts') },
        // One React for everything in the graph, wherever an addon lives and whatever the host app has installed.
        dedupe: ['react', 'react-dom'],
      },
      plugins: [tailwindcss()],
      build: {
        emptyOutDir: true,
        target: 'esnext',
        // Sizes are Storybook's to watch, not something to report to the user on every link.
        reportCompressedSize: false,
        chunkSizeWarningLimit: Infinity,
        watch: onRelink ? {} : null,
        // "use client" means nothing here: each environment is one graph that runs in one place.
        rolldownOptions: { onwarn: (warning, warn) => void (warning.code !== 'MODULE_LEVEL_DIRECTIVE' && warn(warning)) },
      },
      environments: {
        client: {
          build: {
            outDir,
            manifest: true,
            // The page lists what it needs itself (see `assets`), and all CSS is one file that the page links.
            modulePreload: false,
            cssCodeSplit: false,
            rolldownOptions: { input: path.join(workDir, 'client.js'), output: { codeSplitting: { groups } } },
          },
        },
        ssr: {
          // Nothing is left for Node to find at run time: its React is the one in this graph too.
          resolve: { noExternal: true },
          build: { outDir: path.join(workDir, 'server'), rolldownOptions: { input: path.join(workDir, 'server.js'), output: { entryFileNames: 'server.mjs' } } },
        },
      },
    });
  } finally {
    if (nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = nodeEnv;
  }

  type Linked = { manifest: Manifest; server: Server };
  let links = 0;
  const load = async (): Promise<Linked> => ({
    manifest: JSON.parse(await readFile(path.join(outDir, '.vite/manifest.json'), 'utf8')),
    // Node keeps a module for as long as the process lives, so each link's module has a name of its own.
    server: (await import(`${pathToFileURL(path.join(workDir, 'server/server.mjs')).href}?link=${links++}`)).default,
  });

  const built: unknown[] = [];
  for (const environment of [builder.environments.client, builder.environments.ssr]) built.push(await builder.build(environment));

  let linked: Promise<Linked>;
  let close = async () => {};
  if (onRelink) {
    // Each environment has its own watcher. A link is done when none of them is building.
    const watchers = built as Rolldown.RolldownWatcher[];
    let building = watchers.length;
    let failure: unknown;
    let settle!: { resolve: (linked: Promise<Linked>) => void; reject: (error: unknown) => void };
    const start = () => {
      linked = new Promise<Linked>((resolve, reject) => (settle = { resolve, reject }));
      // A failed link is reported by the page that asks for it.
      linked.catch(() => {});
    };
    start();
    let first = true;
    for (const watcher of watchers) {
      let busy = true;
      watcher.on('event', (event) => {
        if (event.code === 'START' && !busy) {
          busy = true;
          if (building++ === 0) start();
        }
        if (event.code === 'BUNDLE_END' || event.code === 'ERROR') void event.result?.close();
        if (event.code === 'ERROR') failure = event.error;
        if (event.code === 'END' && busy) {
          busy = false;
          if (--building > 0) return;
          if (failure) settle.reject(failure);
          else settle.resolve(load());
          failure = undefined;
          if (!first) onRelink();
          first = false;
        }
      });
    }
    close = async () => void (await Promise.all(watchers.map((watcher) => watcher.close())));
  } else {
    linked = load();
  }

  /**
   * What a page needs before it can run, known before the browser asks: the entry, and the chunks
   * of the modules this page imports lazily, with everything those import. Reading them from the
   * build's manifest is Vite's documented way to link a built client from a server-rendered page.
   */
  async function assets(modules: string[]): Promise<Assets> {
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
    modules.forEach((file) => visit(manifest[normalizePath(path.relative(pkgDir, file))]));
    seen.delete(entry);
    return {
      entry: url(entry.file),
      modules: [...seen].map((chunk) => url(chunk.file)),
      styles: chunks.filter((chunk) => chunk.file.endsWith('.css')).map((chunk) => url(chunk.file)),
      // Preloaded, because a font that arrives after the first paint is not swapped in.
      fonts: chunks.filter((chunk) => chunk.file.endsWith('.woff2')).map((chunk) => url(chunk.file)),
    };
  }

  return {
    assets,
    /** The default export of the server's entry, from the latest link. Waits for a link that is running. */
    server: async () => (await linked).server,
    close: () => close(),
  };
}

export type Link<Server> = Awaited<ReturnType<typeof link<Server>>>;
