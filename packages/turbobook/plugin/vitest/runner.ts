// The runner, as the dev server and the static build hold it: asked for stories by id, it answers
// with what each story's page reported. The work is done by Vitest, in a process of its own
// (`runner-process.ts`), started at the first run that is asked for.
import { fork, type ChildProcess } from 'node:child_process';
import path from 'node:path';

import type { StoryId } from '../../src/shared/contracts.ts';
import type { StoryEntry } from '../story-index.ts';
import type { Fact } from './host.ts';
import type { Answer, Ask, Start } from './runner-process.ts';

export type { Fact };
export type Runner = ReturnType<typeof createRunner>;

type Options = Omit<Start, 'concurrency' | 'inPlace' | 'origin'> & {
  /** A server that has the story pages. Without one, `dir` is the folder of a build. */
  origin?: () => string;
  concurrency?: number;
  inPlace?: boolean;
  /** Called once, when Vitest or its browser could not be started. */
  onUnavailable?: (reason: string) => void;
};

export function createRunner({ origin, concurrency = 4, inPlace = true, onUnavailable, ...start }: Options) {
  let child: Promise<ChildProcess | null> | undefined;
  let closed = false;
  let runs = 0;
  /** One run at a time: the next list of stories waits. */
  let line: Promise<unknown> = Promise.resolve();
  let heard = new Map<StoryId, Fact[]>();
  const done = new Map<number, (error?: string) => void>();

  const launch = () =>
    (child ??= new Promise<ChildProcess | null>((resolve) => {
      const forked = fork(path.join(import.meta.dirname, 'runner-process.ts'), [JSON.stringify({ ...start, origin: origin?.(), concurrency, inPlace } satisfies Start)], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
      forked.on('message', (answer: Answer) => {
        if (answer.type === 'ready') resolve(forked);
        else if (answer.type === 'heard') heard.set(answer.said.storyId, answer.said.facts);
        else if (answer.type === 'done') done.get(answer.run)?.(answer.error);
        else if (answer.type === 'unavailable') {
          onUnavailable?.(answer.reason);
          resolve(null);
        }
      });
      forked.on('exit', () => {
        resolve(null);
        for (const finish of done.values()) finish();
        if (!closed) child = undefined;
      });
    }));

  return {
    concurrency,

    /**
     * Runs these stories and resolves to what each reported, the latest of each kind. A story that
     * did not come up has an empty list. `null` when there is nothing to run them with.
     */
    run(stories: StoryEntry[]): Promise<Map<StoryId, Fact[]> | null> {
      const turn = line.then(async () => {
        const running = closed ? null : await launch();
        if (!running || closed) return null;
        heard = new Map();
        const run = ++runs;
        const byFile = Object.fromEntries(Map.groupBy(stories, (story) => path.join(start.root, story.importPath)).entries().map(([file, list]) => [file, list.map((story) => ({ name: story.exportName, id: story.id }))]));
        const error = await new Promise<string | undefined>((resolve) => {
          done.set(run, resolve);
          running.send({ run, stories: byFile } satisfies Ask);
        });
        done.delete(run);
        // A run that was stopped before any story said a word is no run.
        if (error && heard.size === 0) {
          onUnavailable?.(error);
          return null;
        }
        return new Map(stories.map((story) => [story.id, heard.get(story.id) ?? []]));
      });
      line = turn.catch(() => {});
      return turn;
    },

    async close() {
      closed = true;
      const running = await child;
      if (!running?.connected) return;
      await new Promise<void>((resolve) => {
        running.once('exit', () => resolve());
        running.send('close');
        setTimeout(() => running.kill(), 5_000).unref();
      });
    },
  };
}
