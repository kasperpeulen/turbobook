// The static build: `vite build --mode turbobook`. It links the manager as dev does, bundles the
// story pages with the user's Vite, and then asks the manager's server, the same one as in dev, for
// every answer of its API and for the page of every URL, and writes them as files. A plain file
// server is all it needs afterwards.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createIdResolver, type ResolvedConfig, type Rolldown, type ViteBuilder } from 'vite';

import type { Host, Server } from '../src/manager/server.tsx';
import { createRunner } from './vitest/runner.ts';
import type { Link } from './link.ts';
import type { Declared } from './declared.ts';
import type { Addons } from './routes.ts';
import { createServerApi } from './server-api.ts';
import { createSignal } from './signal.ts';
import { storyPageFiles } from './story-page.ts';

type Options = {
  config: ResolvedConfig;
  /** Links the manager into a folder. Its server gets the build's data from `turbobook`. */
  link: (outDir: string, turbobook: Host['turbobook']) => Promise<Link<Server>>;
  addons: () => Promise<Addons>;
  declared: () => Promise<Declared>;
  stories: string[];
  /** The path the build will be served from, without a trailing slash. */
  basename: string;
  outDir: string;
  /** The name of the environment that builds the story pages. */
  preview: string;
  /** The run of every story of the build. `required`: a build without it, or with a story that fails, is no build. */
  run: false | { concurrency?: number; required: boolean };
};

const redirectPage = (url: string) =>
  `<!doctype html>\n<meta charset="utf-8">\n<title>Turbobook</title>\n<link rel="canonical" href="${url}">\n<meta http-equiv="refresh" content="0;url=${url}">\n<script>location.replace(${JSON.stringify(url)} + location.search)</script>\n`;

export async function buildTurbobook(builder: ViteBuilder, { config, link, addons, declared, stories, basename, outDir, preview: previewName, run: running }: Options) {
  const started = performance.now();
  const out = path.resolve(config.root, outDir);
  const { pages, panels } = await addons();
  const timings: Record<string, number> = {};
  const time = async <T>(name: string, work: () => Promise<T>) => {
    const from = performance.now();
    const result = await work();
    timings[name] = Math.round(performance.now() - from);
    return result;
  };
  const written = { pages: 0, storyPages: 0, storiesRun: 0, redirects: 0, answers: 0, pageBytes: 0 };

  // The build's data. The runner is handed the folder of the build, and serves the story pages from it itself.
  let unavailable: string | undefined;
  const runner = running && createRunner({ root: config.root, base: basename, dir: out, concurrency: running.concurrency ?? 8, quiet: !process.env.TURBOBOOK_LOUD, onUnavailable: (reason) => void (unavailable = reason) });
  // A story's component is found the way the user's build finds it: their aliases, their resolve options.
  const resolve = createIdResolver(config);
  const { api, run } = createServerApi({
    root: config.root,
    base: basename,
    stories,
    declared,
    resolve: (source, importer) => resolve(builder.environments[previewName], source, importer),
    // Every report of a build is collected from that build, so there is one revision.
    rev: async () => 'build',
    signal: createSignal(),
    runner: runner || undefined,
    live: false,
  });

  // 1. The manager: the same link as in dev. It empties the folder, so it goes first. There is no
  // server in production, so the server it links answers everything now (steps 4 and 5).
  /** The addresses the API was asked for. After the answers are written, those are what the pages ask while they are rendered. */
  const asked = new Set<string>();
  const manager = await time('link manager', () => link(out, (address) => (asked.add(address), api)));
  const server = await manager.server();

  // 2. The story pages: the user's code, built by the user's own plugins. One entry per story file.
  const bundled = [await time('bundle story pages', () => builder.build(builder.environments[previewName]))].flat()[0] as Rolldown.RolldownOutput;
  const chunks = bundled.output.filter((file) => file.type === 'chunk');

  const write = async (file: string, content: string) => {
    await mkdir(path.dirname(path.join(out, file)), { recursive: true });
    await writeFile(path.join(out, file), content);
  };
  const { entries } = await time('index', () => api.index());
  await time('story pages', async () => {
    for (const story of entries.values()) {
      if (story.type !== 'story') continue;
      for (const [file, content] of Object.entries(storyPageFiles(story, { root: config.root, base: config.base, chunks }))) await write(file, content);
      written.storyPages++;
    }
  });
  // 3. What a story reports once it runs (its values, its height) is part of the answers and the
  // pages made next. So every story page that was just written runs once, and the reports are
  // frozen with the build.
  await time('run stories', async () => {
    const result = await run();
    if (runner) await runner.close();
    const total = [...entries.values()].filter((entry) => entry.type === 'story').length;
    const without = 'The build has none of what a story reports: its values, its height, its status.';
    if (running && !result) {
      const reason = `Turbobook: nothing to run the stories with (${unavailable ?? 'the runner stopped'}).`;
      if (running.required) throw new Error(`${reason} Install \`vitest\`, \`@vitest/browser-playwright\` and \`playwright\`, and a browser, or build without a run: \`turbobook({ run: false })\`.`);
      config.logger.warn(`${reason} ${without}`);
    }
    const { ran, failed } = result ?? { ran: 0, failed: [] };
    written.storiesRun = ran;
    for (const { id, message } of failed) config.logger.warn(`Turbobook: the story "${id}" failed when it ran. ${message}`);
    if (running && running.required && ran < total) throw new Error(`Turbobook: ${total - ran} of ${total} stories did not run.`);
    if (running && running.required && failed.length > 0) throw new Error(`Turbobook: ${failed.length} of ${ran} stories failed when they ran.`);
  });

  // 4. Every answer of the API is a file at its own address: what the browser fetches when it
  // navigates, and what a command line or an agent reads.
  const frozen = await time('answers', () => server.freeze(out));
  written.answers = frozen.length;
  // From here on, what is asked is asked by a page.
  asked.clear();

  // 5. The page of every URL there is: the pages of the index, and the pages that have no parameter (the settings pages).
  const pathnames = ['/', ...pages.filter((page) => !page.path.includes('$')).map((page) => `/${page.path}`)];
  for (const page of entries.values()) {
    if (page.type === 'docs') pathnames.push(`/docs/${page.id}`);
    else pathnames.push(`/story/${page.id}`, ...panels.map((panel) => `/story/${page.id}/${panel.path}`));
  }
  await time('render', async () => {
    for (const pathname of pathnames) {
      const response = await server.fetch(new Request(`http://turbobook${basename}${pathname}`));
      const file = path.join(pathname.slice(1), 'index.html');
      if (response.status >= 300 && response.status < 400) {
        await write(file, redirectPage(response.headers.get('location')!));
        written.redirects++;
        continue;
      }
      // A build chose this URL itself: a page that cannot be made stops it.
      if (!response.ok) throw new Error(`${pathname} could not be rendered: the manager's server answered ${response.status}.`);
      const html = await response.text();
      await write(file, html);
      written.pages++;
      written.pageBytes += html.length;
    }
  });
  // A page that was rendered here asked this process. The browser will ask for a file: an answer
  // that is not one would be missing on the first navigation.
  const files = new Set(frozen.map((file) => path.relative(path.join(out, 'api'), file).replace(/\.json$/, '')));
  const missing = [...asked].filter((address) => !files.has(address));
  if (missing.length > 0) {
    throw new Error(`The static build has no file for ${missing.length} answers its pages asked for, the first one "api/${missing[0]}.json". A route with a parameter says which ids there are: give it \`everyStory\`, \`everyDocsPage\` or \`ssgParams\` from "turbobook/server".`);
  }

  timings.total = Math.round(performance.now() - started);
  await writeFile(path.join(out, 'build-report.json'), JSON.stringify({ ...written, timingsMs: timings }, null, 2));
  config.logger.info(`\nTurbobook: ${written.pages} pages, ${written.storyPages} story pages, ${written.redirects} redirects and ${written.answers} answers in ${outDir} (${(timings.total / 1000).toFixed(1)} s)`);
  config.logger.info(`  ${Object.entries(timings).map(([name, ms]) => `${name} ${ms} ms`).join(', ')}`);
}
