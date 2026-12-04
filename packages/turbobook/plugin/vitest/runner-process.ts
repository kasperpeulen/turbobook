// The process that runs stories for the dev server and for the static build: a Vitest that is kept
// between runs. It is a host only. It serves its own test page and tests that hold no story code;
// the story pages come from whoever asked: the dev server, at its address, or the folder of a
// build, which this Vitest then serves as files.
//
// It is a process of its own because a Vitest takes the process it runs in: it exits on a signal
// and on an unhandled rejection, and sets the exit code when a test fails. A dev server is not a
// test run. Storybook's addon, Vitest's editor extension and Histoire start it the same way.
import path from 'node:path';
import sirv from 'sirv';
import type { Plugin } from 'vite';
import type { Reporter, TestCase } from 'vitest/node';

import { HOST, browserOptions, told } from './project.ts';
import type { Said, Told } from './host.ts';

export type Start = {
  root: string;
  /** The base path the story pages are under, without a trailing slash. */
  base: string;
  /** The server that has the story pages. Without one, `dir` is the folder of a build, which this process serves. */
  origin?: string;
  dir?: string;
  concurrency: number;
};
/** A run of these stories, by the file they are in; or the end of the run under way. */
export type Ask = { run: number; stories: NonNullable<Told['stories']> } | { stop: number };
export type Answer = { type: 'ready' } | { type: 'unavailable'; reason: string } | { type: 'heard'; said: Said } | { type: 'done'; run: number; error?: string };

const start = JSON.parse(process.argv[2]) as Start;
const send = (answer: Answer) => process.send!(answer);
const firstLine = (error: unknown) => String((error as Error)?.message ?? error).split('\n')[0];
let asked: NonNullable<Told['stories']> = {};

const reporter: Reporter = {
  onTestCaseResult(test: TestCase) {
    const said = (test.meta() as { turbobook?: Said }).turbobook;
    if (said) send({ type: 'heard', said });
  },
};

const tests: Plugin = {
  name: 'turbobook:story-tests',
  enforce: 'pre',
  // A story file as a test file: nothing of the file's own code, only the tests it was asked for.
  load(id) {
    const file = id.split('?')[0];
    if (file in asked) return `import { tests } from ${JSON.stringify(`/@fs${HOST}`)};\ntests(${JSON.stringify(file)});\n`;
  },
  // A static build has no server. This one hands out its files, at the paths the build is served from.
  configureServer(server) {
    if (!start.dir) return;
    const files = sirv(start.dir, { dev: true });
    server.middlewares.use((req, res, next) => {
      const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
      const rest = pathname.startsWith(`${start.base}/`) ? pathname.slice(start.base.length) : undefined;
      // Only what a story page asks for: its own page, and files. Vitest's own pages stay Vitest's.
      if (!rest || (!path.extname(rest) && !rest.startsWith('/preview/'))) return next();
      req.url = rest;
      // A story page that is not in the build is not there, as on any file server. Left to Vite, it
      // would be answered with the project's own `index.html`, and the project's app compiled for it.
      files(req, res, () => (rest.startsWith('/preview/') ? void res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found') : next()));
    });
  },
};

/** Vitest is the project's to install: without it, nothing runs and the asker is told what to add. */
const vitestNode = () =>
  import('vitest/node').catch(() => {
    throw new Error('Vitest is not installed. A run of stories needs `vitest`, `@vitest/browser-playwright` and `playwright` in the project');
  });

try {
  const { createVitest } = await vitestNode();
  const vitest = await createVitest(
    'test',
    {
      // Nothing of the project's config: this Vitest serves its own test page and the tests above, and no user code.
      config: false,
      root: start.root,
      // Keeps the browser and the server between runs.
      watch: true,
      reporters: [reporter],
      maxWorkers: start.concurrency,
      browser: {
        ...(await browserOptions()),
        commands: {
          // The way down is a navigation. A test page on another origin than the story page cannot
          // reach the frame's `navigation`, so this side does it, inside the frame.
          async turbobookShow(context: any, url: string) {
            const frame = (await context.frame()).childFrames()[0];
            await frame.evaluate((next: string) => {
              const result = (globalThis as any).navigation.navigate(next, { history: 'replace', info: { turbobook: 2 } });
              result.committed.catch(() => {});
              result.finished.catch(() => {});
            }, url);
          },
        },
      },
    },
    // Not an app: no page of the project is this server's to answer.
    { plugins: [tests], appType: 'custom', server: { watch: null }, cacheDir: path.join(start.root, 'node_modules/.cache/turbobook/runner'), logLevel: 'error' },
  );
  await vitest.standalone();
  const project = vitest.projects[0];
  const graph = project.vite.environments.client.moduleGraph;

  let line: Promise<unknown> = Promise.resolve();
  let running: number | undefined;
  process.on('message', (ask: Ask | 'close') => {
    if (ask === 'close') return void vitest.close().finally(() => process.exit(0));
    if ('stop' in ask) return void (running === ask.stop && vitest.cancelCurrentRun('keyboard-input'));
    let error: string | undefined;
    line = line
      .then(async () => {
        running = ask.run;
        asked = ask.stories;
        project.provide('turbobook' as never, told({ origin: start.origin ?? '', base: start.base, stories: ask.stories }) as never);
        // The same file can be asked for with other stories than the last time.
        for (const file of Object.keys(asked)) for (const node of graph.getModulesByFile(file) ?? []) graph.invalidateModule(node);
        await vitest.runTestSpecifications(Object.keys(asked).map((file) => project.createSpecification(file)));
        // What stopped the run itself, not a story: a browser that did not start, for one.
        const [stopped] = vitest.state.getUnhandledErrors() as { message?: string }[];
        if (stopped) error = firstLine(stopped);
      })
      .catch((thrown) => void (error = firstLine(thrown)))
      .finally(() => send({ type: 'done', run: ask.run, error }));
  });
  send({ type: 'ready' });
} catch (error) {
  send({ type: 'unavailable', reason: firstLine(error) });
  process.exit(0);
}
