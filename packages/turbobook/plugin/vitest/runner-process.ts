// The process that runs stories for the dev server and for the static build: a Vitest that is kept
// between runs, with the project's own Vite config. Its tests are the stories, as on a command line
// (the project `turbobook`, which the plugin hands to Vitest): each calls the story's own `run`.
//
// It is a process of its own because a Vitest takes the process it runs in: it exits on a signal
// and on an unhandled rejection, and sets the exit code when a test fails. A dev server is not a
// test run. Storybook's addon, Vitest's editor extension and Histoire start it the same way.
//
// It watches no file. Whoever asks for a run says which files changed since the last one, so what
// a run compiles is what the asker's revision is of.
import type { Reporter, TestModule, TestCase } from 'vitest/node';

import { reports, type Json } from '../../src/shared/contracts.ts';
import type { Fact } from '../tests.ts';
import type { Said } from './host.ts';
import { NAME } from './project.ts';

export type Start = {
  root: string;
  /** The project's Vite config. */
  configFile: string | undefined;
  /** The mode the stories are compiled in: that of whoever asks. */
  mode: string;
  /** How many story files run at the same time. */
  concurrency: number;
};
/** A run of these stories, by their file, after these files changed; or the end of the run under way. */
export type Ask =
  | {
      run: number;
      stories: Record<string, { name: string; id: string }[]>;
      changed: string[];
      /** The stories to take a picture of, as their run leaves them. */
      pictures: string[];
    }
  | { stop: number };
export type Answer =
  | { type: 'ready' }
  | { type: 'unavailable'; reason: string }
  | { type: 'heard'; said: Said }
  | { type: 'done'; run: number; error?: string };

const start = JSON.parse(process.argv[2]) as Start;
const send = (answer: Answer) => process.send!(answer);
const firstLine = (error: unknown) => String((error as Error)?.message ?? error).split('\n')[0];
let asked: Extract<Ask, { stories: unknown }>['stories'] = {};

/**
 * Vitest serves a file of the project at its path on disk, and the dev server at its path from the
 * root. A place a fact names (where a play function failed) is named as the dev server names it,
 * so a run says the same wherever it ran.
 */
const fromRoot = (value: Json): Json => {
  if (typeof value === 'string')
    return value.startsWith(`${start.root}/`) ? value.slice(start.root.length) : value;
  if (Array.isArray(value)) return value.map(fromRoot);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, fromRoot(inner)]));
  return value;
};

const reporter: Reporter = {
  onTestCaseResult(test: TestCase) {
    const said = (test.meta() as { turbobook?: Said }).turbobook;
    if (said)
      send({
        type: 'heard',
        said: {
          ...said,
          facts: said.facts.map((fact) => ({ ...fact, value: fromRoot(fact.value) })),
        },
      });
  },
  // A story file that does not load is a failure of each of its stories, as on the story page.
  onTestModuleEnd(module: TestModule) {
    const [error] = module.errors();
    if (!error) return;
    const value = {
      phase: 'failed',
      status: 'error',
      error: { message: error.message, ...(error.stack && { stack: error.stack }) },
    };
    const facts: Fact[] = [{ kind: reports.render.kind, scope: 'story', value }];
    for (const story of asked[module.moduleId] ?? [])
      send({ type: 'heard', said: { storyId: story.id, facts } });
  },
};

// The plugin under this Vitest makes a test of every story (`index.ts`, `everyStory`).
process.env.TURBOBOOK_EVERY_STORY = '1';

try {
  const { createVitest } = await import('vitest/node');
  const vitest = await createVitest(
    'test',
    {
      root: start.root,
      config: start.configFile,
      mode: start.mode,
      // Keeps the browser and the server between runs.
      watch: true,
      reporters: [reporter],
      maxWorkers: start.concurrency,
    },
    { server: { watch: null }, logLevel: 'error' },
  );
  await vitest.standalone();
  const project = vitest.projects.find(
    (project) =>
      project.name.replace(/ \(.*\)$/, '') === NAME ||
      project.name.replace(/ \(.*\)$/, '').endsWith(`:${NAME}`),
  );
  if (!project)
    throw new Error(
      'The project has no Vitest project of stories: is `turbobook()` in its Vite config?',
    );

  // Whoever started this process is gone (a command line that was stopped, or killed): so is the reason to run.
  process.once('disconnect', () => void vitest.close().finally(() => process.exit(0)));
  let line: Promise<unknown> = Promise.resolve();
  let running: number | undefined;
  process.on('message', (ask: Ask | 'close') => {
    if (ask === 'close') return void vitest.close().finally(() => process.exit(0));
    if ('stop' in ask)
      return void (running === ask.stop && vitest.cancelCurrentRun('keyboard-input'));
    let error: string | undefined;
    line = line
      .then(async () => {
        running = ask.run;
        asked = ask.stories;
        for (const file of ask.changed) vitest.invalidateFile(file);
        // Told to the test of every story this run, through Vitest's own `provide`.
        project.provide('turbobook', {
          ...project.getProvidedContext().turbobook,
          look: ask.pictures,
        });
        const specifications = Object.entries(asked).map(([file, stories]) =>
          project.createSpecification(file, { testNames: stories.map((story) => story.name) }),
        );
        // What stopped the run itself, not a story: a browser that did not start, for one.
        const [stopped] = (await vitest.runTestSpecifications(specifications)).unhandledErrors as {
          message?: string;
        }[];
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
