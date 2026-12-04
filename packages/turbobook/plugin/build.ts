// The static build: `vite build --mode turbobook`. It links the manager as dev does, bundles the
// story pages with the user's Vite, and then asks the manager's server, the same one as in dev, for
// every answer of its API and for the page of every URL, and writes them as files. A plain file
// server is all it needs afterwards.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { createIdResolver, type ResolvedConfig, type Rolldown, type ViteBuilder } from 'vite';

import type { Host, Server } from '../src/manager/server.tsx';
import { createApp } from '../src/server/app.ts';
import {
  isInline,
  reports,
  storyPageUrl,
  type FactFields,
  type RenderFact,
  type ServerReport,
  type Status,
} from '../src/shared/contracts.ts';
import type { Addons } from './addons.ts';
import { loadApis } from './apis.ts';
import { createCollector } from './collector.ts';
import type { Link } from './link.ts';
import type { ProjectRenderer } from './renderer.ts';
import { createServerApi } from './server-api.ts';
import { createSignal } from './signal.ts';
import { storyPageFiles } from './story-page.ts';

type Options = {
  config: ResolvedConfig;
  /** Links the manager into a folder. Its server asks the build's API through `request`. */
  link: (outDir: string, request: Host['request']) => Promise<Link<Server>>;
  addons: Addons;
  /** The project's preview file, where its own tools are declared. */
  previewFile?: string;
  /** The project's renderer, which reads a component's props. */
  renderer: () => Promise<ProjectRenderer | undefined>;
  stories: string[];
  /** The path the build will be served from, without a trailing slash. */
  basename: string;
  outDir: string;
  /** The name of the environment that builds the story pages. */
  preview: string;
  /** The browser that runs every story of the build once. */
  collector: false | { concurrency?: number };
  /** A story that does not pass its run, or no browser to run them in, fails the build. */
  strict: boolean;
};

/**
 * Why a story did not pass its run, or nothing when it did: it ran to its end, and nothing it
 * reported is an error. A story tagged `!test` is not a test, as in Storybook, and passes whatever it did.
 */
export function shortfall({
  tags,
  reports: facts,
  status,
}: {
  tags: string[];
  reports: Record<string, ServerReport>;
  status?: Status;
}): string | undefined {
  if (tags.includes('!test')) return;
  const render = facts[reports.render.kind]?.value as RenderFact | undefined;
  if (!render) return 'it did not run';
  if (render.phase === 'failed')
    return `it failed: ${(render.error?.message ?? 'no message').split('\n')[0]}`;
  if (render.phase !== 'played')
    return `it did not run to its end: it got as far as "${render.phase}"`;
  if (status !== 'error') return;
  const kinds = Object.values(facts).filter(
    (fact) => (fact.value as FactFields | null)?.status === 'error',
  );
  return `it reported an error (${kinds.map((fact) => fact.kind).join(', ')})`;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

const redirectPage = (url: string) =>
  `<!doctype html>\n<meta charset="utf-8">\n<title>Turbobook</title>\n<link rel="canonical" href="${url}">\n<meta http-equiv="refresh" content="0;url=${url}">\n<script>location.replace(${JSON.stringify(url)} + location.search)</script>\n`;

export async function buildTurbobook(
  builder: ViteBuilder,
  {
    config,
    link,
    addons,
    previewFile,
    renderer,
    stories,
    basename,
    outDir,
    preview: previewName,
    collector,
    strict,
  }: Options,
) {
  const started = performance.now();
  const out = path.resolve(config.root, outDir);
  const timings: Record<string, number> = {};
  const time = async <T>(name: string, work: () => Promise<T>) => {
    const from = performance.now();
    const result = await work();
    timings[name] = Math.round(performance.now() - from);
    return result;
  };
  const written = {
    pages: 0,
    storyPages: 0,
    storiesRun: 0,
    redirects: 0,
    answers: 0,
    pageBytes: 0,
  };

  // The build's data. No server and no port: the browser that runs the stories is handed the files of the build directly.
  // `.localhost` is a secure context, as a deployed Turbobook is: a story that needs one (crypto, a service worker) runs.
  const origin = 'http://turbobook.localhost';
  /** Why no story of this build runs, once that is known. */
  let noBrowser: string | false = !collector && 'the collector is switched off';
  const browser =
    collector &&
    createCollector({
      url: (storyId) => origin + storyPageUrl(basename, { storyId, args: {}, globals: {} }),
      serve: {
        origin,
        async file(pathname) {
          const file = path.join(
            out,
            pathname.slice(basename.length),
            path.extname(pathname) ? '' : 'index.html',
          );
          return readFile(file).then(
            (body) => ({
              body,
              contentType: TYPES[path.extname(file)] ?? 'application/octet-stream',
            }),
            () => undefined,
          );
        },
      },
      concurrency: collector.concurrency ?? 8,
      onUnavailable: (reason) => {
        noBrowser = reason;
        config.logger.warn(
          `Turbobook: no browser to run the stories in (${reason}). The build has none of what a story reports: its values, its height, the toolbar menus.`,
        );
      },
    });
  // A story's component is found the way the user's build finds it: their aliases, their resolve options.
  const resolve = createIdResolver(config);
  const { api, idle } = createServerApi({
    root: config.root,
    base: basename,
    stories,
    previewFile,
    renderer,
    onProblems: (problems) =>
      problems.forEach(({ file, line, message }) =>
        config.logger.warn(
          `Turbobook: ${file}:${line}: ${message}, so the toolbar leaves it out. The server reads the toolbar from the preview file without running it: what is there is a literal.`,
        ),
      ),
    resolve: (source, importer) => resolve(builder.environments[previewName], source, importer),
    // Every report of a build is collected from that build, so there is one revision.
    rev: async () => 'build',
    signal: createSignal(),
    collector: browser || undefined,
    live: false,
  });

  // 1. The manager: the same link as in dev. It empties the folder, so it goes first. There is no
  // server in production, so the server it links answers everything now (steps 4 and 5).
  /** The addresses the API was asked for. After the answers are written, those are what the pages ask while they are rendered. */
  const asked = new Set<string>();
  // The API runs in this process: the core's endpoints, and those the addons name, loaded as the modules they are.
  const app = createApp(
    await time('load endpoints', () => loadApis(addons.apis, config.root)),
    (address) => (asked.add(address), api),
  );
  const manager = await time('link manager', () => link(out, app.request));
  const server = await manager.server();
  const { pages, panels } = server.routes;

  // 2. The story pages: the user's code, built by the user's own plugins. One entry per story file.
  const bundled = [
    await time('bundle story pages', () => builder.build(builder.environments[previewName])),
  ].flat()[0] as Rolldown.RolldownOutput;
  const chunks = bundled.output.filter((file) => file.type === 'chunk');

  const write = async (file: string, content: string) => {
    await mkdir(path.dirname(path.join(out, file)), { recursive: true });
    await writeFile(path.join(out, file), content);
  };
  const { entries } = await time('index', () => api.index());
  await time('story pages', async () => {
    for (const story of entries.values()) {
      if (story.type !== 'story') continue;
      for (const [file, content] of Object.entries(
        storyPageFiles(story, { root: config.root, base: config.base, chunks }),
      ))
        await write(file, content);
      written.storyPages++;
    }
  });
  // 3. What a story reports once it runs (its values, its height) is part of the answers and the
  // pages made next. So every story page that was just written runs once, and the reports are
  // frozen with the build.
  /** With `strict`: what is wrong with this build. It is written whole all the same, and fails at its end. */
  const wrong: string[] = [];
  await time('run stories', async () => {
    // The build is someone who asks for a run of every story. What that run was is frozen with the
    // rest: the test widget of a static build shows it.
    await api.run();
    await idle();
    written.storiesRun = (await api.tests()).done;
    // The pages need what every other story reports too (a story that is no test, the inline story
    // of a docs page): they run as a page asks for them, at the same time.
    const stories = [...entries.values()].filter((entry) => entry.type === 'story');
    const ran = await Promise.all(
      stories.map(
        async (story) =>
          [
            story.id,
            (await api.story(story.id))?.reports[reports.render.kind]?.value as
              | RenderFact
              | undefined,
          ] as const,
      ),
    );
    for (const [id, render] of ran)
      if (render?.phase === 'failed')
        config.logger.warn(
          `Turbobook: the story "${id}" failed when it ran. ${render.error?.message ?? 'It failed.'}`,
        );
    if (browser) await browser.close();
    if (!strict) return;
    if (noBrowser) return void wrong.push(`no browser ran its stories (${noBrowser})`);
    for (const entry of entries.values()) {
      const short = entry.type === 'story' && shortfall((await api.story(entry.id))!);
      if (short) wrong.push(`${entry.id}: ${short}`);
    }
  });

  // 4. Every answer of the API is a file at its own address: what the browser fetches when it
  // navigates, and what a command line or an agent reads.
  const frozen = await time('answers', () => app.freeze(out));
  written.answers = frozen.length;
  // From here on, what is asked is asked by a page.
  asked.clear();

  // 5. The page of every URL there is: the pages of the index, and the pages that have no parameter (the settings pages).
  const pathnames = ['/', ...pages.map((page) => `/${page}`)];
  for (const page of entries.values()) {
    if (page.type === 'docs') pathnames.push(`/docs/${page.id}`);
    // An inline story of a docs page has a story page and no page in the manager.
    else if (!isInline(page))
      pathnames.push(`/story/${page.id}`, ...panels.map((panel) => `/story/${page.id}/${panel}`));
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
      if (!response.ok)
        throw new Error(
          `${pathname} could not be rendered: the manager's server answered ${response.status}.`,
        );
      const html = await response.text();
      await write(file, html);
      written.pages++;
      written.pageBytes += html.length;
    }
  });
  // A page that was rendered here asked this process. The browser will ask for a file: an answer
  // that is not one would be missing on the first navigation.
  const files = new Set(
    frozen.map((file) => path.relative(path.join(out, 'api'), file).replace(/\.json$/, '')),
  );
  const missing = [...asked].filter((address) => !files.has(address));
  if (missing.length > 0) {
    throw new Error(
      `The static build has no file for ${missing.length} answers its pages asked for, the first one "api/${missing[0]}.json". A route with a parameter says which ids there are: give it \`everyStory\`, \`everyDocsPage\` or \`ssgParams\` from "turbobook/server".`,
    );
  }

  timings.total = Math.round(performance.now() - started);
  await writeFile(
    path.join(out, 'build-report.json'),
    JSON.stringify({ ...written, timingsMs: timings }, null, 2),
  );
  config.logger.info(
    `\nTurbobook: ${written.pages} pages, ${written.storyPages} story pages, ${written.redirects} redirects and ${written.answers} answers in ${outDir} (${(timings.total / 1000).toFixed(1)} s)`,
  );
  config.logger.info(
    `  ${Object.entries(timings)
      .map(([name, ms]) => `${name} ${ms} ms`)
      .join(', ')}`,
  );
  if (wrong.length > 0)
    throw new Error(
      `The static build is strict, and it is not right:\n${wrong.map((line) => `  ${line}`).join('\n')}${noBrowser ? '' : '\nA story that does this on purpose is tagged `!test`.'}`,
    );
}
