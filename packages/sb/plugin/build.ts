// The static build: `vite build --mode storybook`. It bundles the manager and the story pages with
// the user's Vite, then runs the same server entry as dev once per URL and writes the answers as
// files. A plain file server is all it needs afterwards.
import { cp, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer, type ResolvedConfig, type Rolldown, type RunnableDevEnvironment, type ViteBuilder } from 'vite';

import type { Handler } from '../src/manager/server.tsx';
import { CORE_ASSETS } from './dev.ts';
import { measureHeights } from './measure.ts';
import { VIRTUAL, type Route } from './routes.ts';
import { createServerApi } from './server-api.ts';
import { storyPage } from './story-page.ts';

type Options = {
  config: ResolvedConfig;
  routes: () => Promise<Route[]>;
  stories: string[];
  /** The path the build will be served from, without a trailing slash. */
  basename: string;
  outDir: string;
  pkgDir: string;
  environments: { manager: string; server: string; preview: string };
  /** Tells the plugin instance of the server below which base path to render for. */
  renderFor: (basename: string | undefined) => void;
};

type Chunk = Rolldown.OutputChunk & { viteMetadata?: { importedCss: Set<string> } };

/** The output of one environment's build, and the import closure of its entry chunks. */
function outputOf(result: unknown) {
  const { output } = [result].flat()[0] as Rolldown.RolldownOutput;
  const chunks = new Map(output.filter((file): file is Chunk => file.type === 'chunk').map((chunk) => [chunk.fileName, chunk]));
  const closure = (entries: Chunk[]) => {
    const seen = new Set<Chunk>();
    const visit = (chunk: Chunk) => {
      if (seen.has(chunk)) return;
      seen.add(chunk);
      chunk.imports.forEach((file) => chunks.has(file) && visit(chunks.get(file)!));
    };
    entries.forEach(visit);
    return [...seen];
  };
  return { chunks: [...chunks.values()], closure };
}

const redirectPage = (url: string) =>
  `<!doctype html>\n<meta charset="utf-8">\n<title>Storybook</title>\n<link rel="canonical" href="${url}">\n<meta http-equiv="refresh" content="0;url=${url}">\n<script>location.replace(${JSON.stringify(url)} + location.search)</script>\n`;

export async function buildStorybook(builder: ViteBuilder, { config, routes: getRoutes, stories, basename, outDir, pkgDir, environments, renderFor }: Options) {
  const started = performance.now();
  const out = path.resolve(config.root, outDir);
  const url = (file: string) => `${basename}/${file}`;
  const routes = await getRoutes();
  const timings: Record<string, number> = {};
  const time = async <T>(name: string, work: () => Promise<T>) => {
    const from = performance.now();
    const result = await work();
    timings[name] = Math.round(performance.now() - from);
    return result;
  };

  // 1. The manager: the entry, plus one entry chunk per route, so each route's files are known.
  const manager = outputOf(await time('bundle manager', () => builder.build(builder.environments[environments.manager])));
  const entry = manager.chunks.find((chunk) => chunk.isEntry && chunk.name === 'entry')!;
  const routeChunk = new Map(routes.map((route) => [route.id, manager.chunks.find((chunk) => chunk.isEntry && chunk.name === `route-${route.id}`)]));
  await cp(path.join(pkgDir, 'dist/client/assets'), path.join(out, 'assets'), { recursive: true });

  /** What a page needs: known before any request, because the build knows every chunk's imports. */
  const assets = (routeIds: string[]) => {
    const matched = routeIds.filter((id) => routeChunk.get(id));
    return {
      css: url(CORE_ASSETS.css),
      fonts: CORE_ASSETS.fonts.map(url),
      preload: manager.closure([entry, ...matched.map((id) => routeChunk.get(id)!)]).map((chunk) => url(chunk.fileName)),
      bootstrap: `<script type="module">
import { hydrate, routes } from "${url(entry.fileName)}";
${matched.map((id, i) => `import * as m${i} from "${url(routeChunk.get(id)!.fileName)}";`).join('\n')}
hydrate({ routes, preloaded: { ${matched.map((id, i) => `${JSON.stringify(id)}: m${i}`).join(', ')} } });
</script>`,
    };
  };

  // 2. The story pages: the user's code, built by the user's own plugins. One entry per story file.
  const preview = outputOf(await time('bundle story pages', () => builder.build(builder.environments[environments.preview])));
  const storyChunk = new Map(preview.chunks.filter((chunk) => chunk.facadeModuleId?.startsWith(`\0${VIRTUAL}story:`)).map((chunk) => [chunk.facadeModuleId!.slice(`\0${VIRTUAL}story:`.length), chunk]));

  // 3. There is no server in production, so every loader runs now. Server code is not bundled:
  // it runs in the same module runner as in dev, so a data function behaves the same in both.
  renderFor(basename);
  const server = await createServer({
    configFile: config.configFile,
    root: config.root,
    mode: config.mode,
    base: config.base,
    logLevel: 'warn',
    appType: 'custom',
    cacheDir: 'node_modules/.vite-storybook-build',
    server: { middlewareMode: true, ws: false, watch: null },
  });
  const written = { pages: 0, storyPages: 0, measured: 0, redirects: 0, dataFiles: 0, pageBytes: 0 };
  try {
    const resolver = server.environments.client.pluginContainer;
    const { api, heights } = createServerApi({ root: config.root, stories, routes: getRoutes, resolve: async (source, importer) => (await resolver.resolveId(source, importer))?.id });
    const handler = (await (server.environments[environments.server] as RunnableDevEnvironment).runner.import(`${VIRTUAL}server`)).default as Handler;
    const request = (pathname: string) => new Request(`http://storybook${basename}${pathname}`);
    const write = async (file: string, content: string) => {
      await mkdir(path.dirname(path.join(out, file)), { recursive: true });
      await writeFile(path.join(out, file), content);
    };

    const { entries } = await time('index', () => api.index());
    const panels = routes.filter((route) => route.parent === 'story' && route.path);
    // Every URL there is: the pages of the index, and the routes that are one page each (the settings pages).
    const pathnames = ['/', ...routes.filter((route) => route.component && route.id !== 'root' && !route.pattern.includes(':')).map((route) => route.pattern)];
    for (const page of entries.values()) {
      if (page.type === 'docs') pathnames.push(`/docs/${page.id}`);
      else pathnames.push(`/story/${page.id}`, ...panels.map((panel) => `/story/${page.id}/${panel.path}`));
    }

    await time('story pages', async () => {
      for (const story of entries.values()) {
        if (story.type !== 'story') continue;
        const chunk = storyChunk.get(story.importPath);
        if (!chunk) throw new Error(`No chunk was built for ${story.importPath}.`);
        const files = preview.closure([chunk]);
        const head = [
          ...files.flatMap((file) => [...(file.viteMetadata?.importedCss ?? [])]).map((css) => `<link rel="stylesheet" href="${config.base}${css}">`),
          ...files.filter((file) => file !== chunk).map((file) => `<link rel="modulepreload" href="${config.base}${file.fileName}">`),
        ];
        await write(`preview/${story.id}/index.html`, (await storyPage(api, story.id, () => `${config.base}${chunk.fileName}`, head.join('\n')))!);
        written.storyPages++;
      }
    });
    // A docs page shows each story in a frame, and the page has to say how tall that frame is.
    await time('measure story heights', async () => {
      const ids = [...entries.values()].filter((entry) => entry.type === 'story').map((entry) => entry.id);
      const measured = await measureHeights(out, basename, ids);
      if (measured) heights.setAll(measured);
      else config.logger.warn('Storybook: no Chrome to measure the stories with. Docs pages use the heights of an earlier run, or a default.');
      written.measured = Object.keys(measured ?? {}).length;
    });

    await time('render', async () => {
      const dataFiles = new Set<string>();
      for (const pathname of pathnames) {
        const response = await handler.document(request(pathname), { context: api, assets, live: false });
        const file = path.join(pathname.slice(1), 'index.html');
        if (response.status >= 300 && response.status < 400) {
          await write(file, redirectPage(response.headers.get('location')!));
          written.redirects++;
        } else {
          const html = await response.text();
          await write(file, html);
          written.pages++;
          written.pageBytes += html.length;
        }
        // The loaders ran once here. Their answers are the files the browser fetches when it navigates.
        for (const match of handler.match(`${basename}${pathname}`) ?? []) {
          const route = routes.find((candidate) => candidate.id === match.id);
          if (!route?.loader) continue;
          const own = match.pathname.slice(basename.length) || '/';
          const dataFile = `_data/${match.id}${own === '/' ? '' : own}.json`;
          if (dataFiles.has(dataFile)) continue;
          dataFiles.add(dataFile);
          await write(dataFile, JSON.stringify((await handler.data(request(own), match.id, api)).body));
          written.dataFiles++;
        }
      }
    });

  } finally {
    renderFor(undefined);
    await server.close();
  }
  timings.total = Math.round(performance.now() - started);
  await writeFile(path.join(out, 'build-report.json'), JSON.stringify({ ...written, timingsMs: timings }, null, 2));
  config.logger.info(`\nStorybook: ${written.pages} pages, ${written.storyPages} story pages, ${written.redirects} redirects and ${written.dataFiles} data files in ${outDir} (${(timings.total / 1000).toFixed(1)} s)`);
  config.logger.info(`  ${Object.entries(timings).map(([name, ms]) => `${name} ${ms} ms`).join(', ')}`);
}
