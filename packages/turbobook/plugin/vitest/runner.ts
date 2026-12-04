// What runs a story outside a tab: the `Runner` that `tests.ts` asks. It is handed stories and
// says what each one's page reported. The work is done by Vitest, in a process of its own
// (`runner-process.ts`) that is started by the first run and stops when nothing has asked for a while.
import { fork, type ChildProcess } from 'node:child_process';
import path from 'node:path';

import type { StoryId } from '../../src/shared/contracts.ts';
import type { StoryEntry } from '../story-index.ts';
import type { Runner } from '../tests.ts';
import type { Answer, Ask, Start } from './runner-process.ts';

type Options = Pick<Start, 'root' | 'base' | 'dir'> & {
  /** The stories there are: a run is asked for by id, and Vitest runs files and names. */
  stories: () => Promise<StoryEntry[]>;
  /** A server that has the story pages. Without one, `dir` is the folder of a build. */
  origin?: () => string;
  /** How many story files run at the same time. */
  concurrency?: number;
};

/** A runner that has had nothing to run for this long stops: its browser holds memory by the gigabyte. */
const IDLE_MS = 60_000;

export function createRunner({ stories, origin, concurrency = 4, ...start }: Options) {
  let child: Promise<ChildProcess> | undefined;
  let closed = false;
  let runs = 0;
  let idle: NodeJS.Timeout | undefined;
  /** One run at a time: the next list of stories waits. */
  let line: Promise<unknown> = Promise.resolve();
  /** What the run under way hears from the process. */
  let hearing: ((answer: Answer) => void) | undefined;

  const launch = () =>
    (child ??= new Promise<ChildProcess>((resolve, reject) => {
      const forked = fork(path.join(import.meta.dirname, 'runner-process.ts'), [JSON.stringify({ ...start, origin: origin?.(), concurrency } satisfies Start)], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
      forked.on('message', (answer: Answer) => {
        if (answer.type === 'ready') resolve(forked);
        else if (answer.type === 'unavailable') reject(new Error(answer.reason));
        else hearing?.(answer);
      });
      forked.on('exit', () => {
        // The next run starts a new one.
        child = undefined;
        reject(new Error('The process that runs the stories stopped.'));
        hearing?.({ type: 'done', run: runs, error: 'The process that runs the stories stopped.' });
      });
    }));

  const stop = async () => {
    clearTimeout(idle);
    const running = await child?.catch(() => undefined);
    child = undefined;
    if (!running?.connected) return;
    await new Promise<void>((resolve) => {
      running.once('exit', () => resolve());
      running.send('close');
      // A process that does not answer is ended.
      setTimeout(() => running.kill(), 5_000).unref();
    });
  };

  const run: Runner = (storyIds, { signal, reported }) => {
    const turn = line.then(async () => {
      if (closed || signal.aborted || storyIds.length === 0) return;
      clearTimeout(idle);
      const asked = new Set(storyIds);
      const files = Object.fromEntries(
        Map.groupBy((await stories()).filter((story) => asked.has(story.id)), (story) => path.join(start.root, story.importPath))
          .entries()
          .map(([file, list]) => [file, list.map((story) => ({ name: story.exportName, id: story.id }))]),
      );
      try {
        const running = await launch();
        const run = ++runs;
        const error = await new Promise<string | undefined>((resolve) => {
          hearing = (answer) => {
            if (answer.type === 'heard' && asked.delete(answer.said.storyId)) reported(answer.said.storyId, answer.said.facts);
            else if (answer.type === 'done' && answer.run === run) resolve(answer.error);
          };
          const halt = () => running.connected && running.send({ stop: run } satisfies Ask);
          signal.addEventListener('abort', halt, { once: true });
          running.send({ run, stories: files } satisfies Ask);
        });
        // A run that was stopped before any story said a word is no run: there is nothing to run them with.
        if (error && asked.size === storyIds.length) throw new Error(error);
        // A story that never said how its run ended did not come up. One that was stopped before it began says nothing.
        if (!signal.aborted) for (const storyId of asked) reported(storyId, []);
      } finally {
        hearing = undefined;
        if (!closed) idle = setTimeout(stop, IDLE_MS).unref();
      }
    });
    line = turn.catch(() => {});
    return turn;
  };

  return {
    run,

    /** Ends the process, and with it whatever run is under way. */
    async close() {
      closed = true;
      await stop();
    },
  };
}

export type { StoryId };
