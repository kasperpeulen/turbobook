// The static build: `vite build --mode storybook`. It links the manager as dev does, bundles the
// story pages with the user's Vite, then runs the same server entry as dev once per URL and writes
// the answers as files. A plain file server is all it needs afterwards.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createIdResolver, type ResolvedConfig, type Rolldown, type ViteBuilder } from 'vite';

import type { Handler } from '../src/manager/server.tsx';
import { storyPageUrl } from '../src/shared/contracts.ts';
import { createCollector } from './collector.ts';
import type { Link } from './link.ts';
import { componentsOf, type Route } from './routes.ts';
import { createServerApi } from './server-api.ts';
import { createSignal } from './signal.ts';
import { STORY, storyPage } from './story-page.ts';

type Options = {
  config: ResolvedConfig;
  /** Links the manager into a folder. */
  link: (outDir: string) => Promise<Link<Handler>>;
  routes: () => Promise<Route[]>;
  stories: string[];
  /** The path the build will be served from, without a trailing slash. */
  basename: string;
  outDir: string;
  /** The name of the environment that builds the story pages. */
  preview: string;
  /** The browser that runs every story of the build once. */
  collector: false | { concurrency?: number };
};

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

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

export async function buildStorybook(builder: ViteBuilder, { config, link, routes: getRoutes, stories, basename, outDir, preview: previewName, collector }: Options) {
  const started = performance.now();
  const out = path.resolve(config.root, outDir);
  const routes = await getRoutes();
  const timings: Record<string, number> = {};
  const time = async <T>(name: string, work: () => Promise<T>) => {
    const from = performance.now();
    const result = await work();
    timings[name] = Math.round(performance.now() - from);
    return result;
  };

  // 1. The manager: the same link as in dev. It empties the folder, so it goes first. There is no
  // server in production, so the module it links for the server renders every page now (step 3).
  const manager = await time('link manager', () => link(out));
  const handler = await manager.server();
  const assets = (routeIds: string[]) => manager.assets(componentsOf(routes, routeIds));

  // 2. The story pages: the user's code, built by the user's own plugins. One entry per story file.
  const preview = outputOf(await time('bundle story pages', () => builder.build(builder.environments[previewName])));
  const storyChunk = new Map(preview.chunks.filter((chunk) => chunk.facadeModuleId?.startsWith(`\0${STORY}`)).map((chunk) => [chunk.facadeModuleId!.slice(STORY.length + 1), chunk]));

  // 3. Every loader runs now, and its answer becomes a file.
  const written = { pages: 0, storyPages: 0, storiesRun: 0, redirects: 0, dataFiles: 0, pageBytes: 0 };
  // No server and no port: the browser that runs the stories is handed the files of the build directly.
  // `.localhost` is a secure context, as a deployed Storybook is: a story that needs one (crypto, a service worker) runs.
  const origin = 'http://storybook.localhost';
  const browser =
    collector &&
    createCollector({
      url: (storyId) => origin + storyPageUrl(basename, { storyId, args: {}, globals: {} }),
      serve: {
        origin,
        async file(pathname) {
          const file = path.join(out, pathname.slice(basename.length), path.extname(pathname) ? '' : 'index.html');
          return readFile(file).then((body) => ({ body, contentType: TYPES[path.extname(file)] ?? 'application/octet-stream' }), () => undefined);
        },
      },
      concurrency: collector.concurrency ?? 8,
      onUnavailable: (reason) => config.logger.warn(`Storybook: no browser to run the stories in (${reason}). The build has none of what a story reports: its values, its height, the toolbar menus.`),
    });
  // A story's component is found the way the user's build finds it: their aliases, their resolve options.
  const resolve = createIdResolver(config);
  const { api, fill } = createServerApi({
    root: config.root,
    base: basename,
    stories,
    routes: getRoutes,
    resolve: (source, importer) => resolve(builder.environments[previewName], source, importer),
    // Every report of a build is collected from that build, so there is one revision.
    rev: async () => 'build',
    signal: createSignal(),
    collector: browser || undefined,
    live: false,
  });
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
  // What a story reports once it runs (its values, its height) is part of the pages rendered next.
  // So every story page that was just written runs once, and the reports are frozen with the build.
  await time('run stories', async () => {
    const { ran, failed } = await fill();
    written.storiesRun = ran;
    for (const { id, message } of failed) config.logger.warn(`Storybook: the story "${id}" failed when it ran. ${message}`);
    if (browser) await browser.close();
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
  timings.total = Math.round(performance.now() - started);
  await writeFile(path.join(out, 'build-report.json'), JSON.stringify({ ...written, timingsMs: timings }, null, 2));
  config.logger.info(`\nStorybook: ${written.pages} pages, ${written.storyPages} story pages, ${written.redirects} redirects and ${written.dataFiles} data files in ${outDir} (${(timings.total / 1000).toFixed(1)} s)`);
  config.logger.info(`  ${Object.entries(timings).map(([name, ms]) => `${name} ${ms} ms`).join(', ')}`);
}
