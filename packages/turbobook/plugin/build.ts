import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

// The static build: `vite build --mode turbobook`. It links the manager as dev does, bundles the
// story pages with the user's Vite, and then asks the manager's server, the same one as in dev, for
// every answer of its API and for the page of every URL, and writes them as files. A plain file
// server is all it needs afterwards.
import type { FormatConfig } from 'oxfmt';
import { createIdResolver, type ResolvedConfig, type Rolldown, type ViteBuilder } from 'vite';

import type { Host, Server } from '../src/manager/server.tsx';
import { createApp } from '../src/server/app.ts';
import {
  isInline,
  isTest,
  reports,
  type FactFields,
  type RenderFact,
  type ServerReport,
  type Status,
} from '../src/shared/contracts.ts';
import type { Addons } from './addons.ts';
import { loadApis } from './apis.ts';
import type { Link } from './link.ts';
import type { ProjectRenderer } from './renderer.ts';
import { createServerApi } from './server-api.ts';
import { createSignal } from './signal.ts';
import { storyPageFiles } from './story-page.ts';
import { createRunner } from './vitest/runner.ts';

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
  /** What runs every story of the build once. A story that does not pass its run, or nothing to run them with, fails the build. */
  run: false | { concurrency?: number };
  /** Tags every story starts with, after Storybook's own (`createServerApi`). */
  tags: string[];
  /** How the project formats its code (`TurbobookOptions.format`). */
  format?: FormatConfig;
};

/**
 * Why a story did not pass its run, or nothing when it did: it ran to its end, and nothing it
 * reported is an error. A story that is no test (tagged `!test`, as in Storybook, or a piece of a docs page) passes whatever it did.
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
  if (!isTest({ tags })) return;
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

/** What a static host serves for an address it has no file for: a convention of the hosts. */
const NOT_FOUND = '404.html';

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
    run,
    tags,
    format,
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

  // The build's data. The stories run through Vitest, compiled in the build's mode from the project's sources.
  const runner =
    run &&
    createRunner({
      root: config.root,
      configFile: config.configFile,
      mode: config.mode,
      concurrency: run.concurrency ?? 8,
      stories: async () =>
        [...(await api.index()).entries.values()].filter((entry) => entry.type === 'story'),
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
    tags,
    format,
    // Every report of a build is of the run of that build, so there is one revision.
    rev: async () => 'build',
    signal: createSignal(),
    run: runner ? runner.run : undefined,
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
  const { pages } = server;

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
  /** What is wrong with this build. It is written whole all the same, and fails at its end. */
  const wrong: string[] = [];
  if (runner) {
    await time('run stories', async () => {
      // The build asks for a run of every story. First of what is no test (a story tagged `!test`, the
      // inline story of a docs page), whose values and height its pages need too; then of the tests,
      // as someone at the test widget asks for them. That run is frozen with the rest: the test
      // widget of a static build shows it.
      const others = [...entries.values()].flatMap((entry) =>
        entry.type === 'story' && !isTest(entry) ? [entry.id] : [],
      );
      let ran = 0;
      for (const storyIds of [others, undefined]) {
        if (storyIds?.length === 0) continue;
        await api.run(storyIds && { storyIds });
        await idle();
        const { done, error } = await api.tests();
        ran += done;
        if (error) {
          wrong.push(`nothing ran its stories: ${error}`);
          break;
        }
      }
      await runner.close();
      written.storiesRun = ran;
      if (wrong.length > 0) return;
      // A story passed when it ran to its end and said nothing is wrong, not when the runner said it was done.
      for (const entry of entries.values()) {
        const short = entry.type === 'story' && shortfall((await api.story(entry.id))!);
        if (short) wrong.push(`${entry.id}: ${short}`);
      }
    });
  }

  // 4. Every answer of the API is a file at its own address: what the browser fetches when it
  // navigates, and what a command line or an agent reads.
  const frozen = await time('answers', () => app.freeze(out));
  written.answers = frozen.length;
  // From here on, what is asked is asked by a page.
  asked.clear();

  // 5. The page of every path there is: the pages of the index, and the pages that have no
  // parameter (the settings pages). A query is not a page: which panel is open, the args, the
  // globals. The one file of a path answers all of them, and applies them when it comes to life.
  const pathnames = ['/', ...pages.map((page) => `/${page}`)];
  for (const page of entries.values()) {
    if (page.type === 'docs') pathnames.push(`/docs/${page.id}`);
    // An inline story of a docs page has a story page and no page in the manager.
    else if (!isInline(page)) pathnames.push(`/story/${page.id}`);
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
  // 6. Every other address: the manager, with "there is no such page" where a page would be. A
  // host serves this file for an address it has no file for, and the page then looks at the
  // address itself: a story that is not in this build says so in its own place.
  await time('not found', async () => {
    const response = await server.fetch(new Request(`http://turbobook${basename}/${NOT_FOUND}`));
    if (response.status !== 404)
      throw new Error(
        `The page for an address that is not there could not be rendered: the manager's server answered ${response.status}.`,
      );
    await write(NOT_FOUND, await response.text());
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
  if (wrong.length > 0) {
    throw new Error(
      `Turbobook: the stories of this build did not all pass their run:\n${wrong.map((line) => `  ${line}`).join('\n')}\nA story that does this on purpose is tagged \`!test\`. A build without any run is \`turbobook({ run: false })\`.`,
    );
  }
}
