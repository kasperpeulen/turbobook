// What a play function gets to act on the story with: `canvas`, `userEvent`, `expect`, `step` and
// `mount`. Each of them says what it was asked to do, as a step of the run (`core/steps`). Nothing
// is patched for that: these are the objects the page hands out, and each stands in front of the
// library that does the work. Only a story that plays loads this.
import { within } from '@testing-library/dom';
import { userEvent, type UserEvent } from '@testing-library/user-event';
import { processError } from '@vitest/utils/error';

import { encodeValue, PAUSE_AFTER, reports, type ErrorInfo, type StepEntry } from '../shared/contracts.ts';
import { channel, report } from './channel.ts';
import type { PlayContext, Story, StoryContext } from './csf.ts';
import { createExpect } from './expect.ts';
import { callerOf, where, type Site } from './where.ts';

type Options = {
  /** Shows the story. Given when the play function does that itself: otherwise the story is on the page already. */
  mount?: () => void;
  /** What an error says, as a report carries it. */
  describe: (error: unknown) => ErrorInfo;
};

const isThenable = (value: unknown): value is PromiseLike<unknown> => typeof (value as PromiseLike<unknown> | null)?.then === 'function';

/**
 * What a story does once it can be shown: its play function, and then its `afterEach` hooks,
 * however the play function went. Resolves to the first thing that failed, and what it says.
 */
export async function play(story: Story, context: StoryContext, { mount, describe }: Options): Promise<{ error: unknown; says: ErrorInfo } | undefined> {
  const signal = context.abortSignal;
  let shown = !mount;
  const { playing, locate, group } = playContext(context, describe, () => {
    if (!mount) throw new Error('This story was shown before its play function ran. A play function that shows the story itself takes `mount` in its parameter: `play: async ({ mount }) => { … }`.');
    mount();
    shown = true;
  });
  let failure: { error: unknown; says: ErrorInfo } | undefined;
  const attempt = async (part: () => unknown) => {
    try {
      await part();
    } catch (error) {
      if (signal.aborted) return;
      // Asked for after the step that threw it asked, so the step has said that it failed before the run goes on.
      const says = await locate(error);
      failure ??= { error, says };
    }
  };
  await attempt(() => story.play?.(playing));
  if (signal.aborted) return;
  // A play function that took `mount` and is over without the story on the page: it threw before that, or never called it.
  if (!shown) {
    const error = new Error('The play function took `mount` and did not call it, so the story was never shown.');
    return failure ?? { error, says: describe(error) };
  }
  if (story.afterEach.length > 0) {
    await attempt(() =>
      group('afterEach', [], {}, async () => {
        // Every hook runs, also after one that threw.
        let first: { error: unknown } | undefined;
        for (const hook of story.afterEach) {
          if (signal.aborted) return;
          await Promise.resolve(playing)
            .then(hook)
            .catch((error) => void (first ??= { error }));
        }
        if (first) throw first.error;
      }),
    );
  }
  return failure;
}

/**
 * Turns the context of a story into the context of its play function. `locate` is what an error of
 * that play function says, with the place in the author's file it came from. `group` is a step
 * that other steps happen in.
 */
function playContext(context: StoryContext, describe: Options['describe'], mount: () => void) {
  // Aborted when another run takes the place of this one. The next step then throws, so a play
  // function ends at its next step and not at its last line. And it says nothing more: a late
  // word would be heard as the next run's.
  const signal = context.abortSignal;
  const say = (entry: StepEntry) => signal.aborted || report(reports.steps, entry);
  let last = 0;
  /** The `step`s the play function is inside of. */
  const inside: number[] = [];

  /**
   * Where an error came from: the call that threw it (`site` is the stack of that call), or else
   * where the error itself was made. Asked once per error, so the step that failed, the steps
   * around it and the run that failed with it all say the same, in that order.
   */
  const located = new WeakMap<object, Promise<ErrorInfo>>();
  function locate(reason: unknown, site?: string): Promise<ErrorInfo> {
    const key = typeof reason === 'object' && reason ? reason : undefined;
    const known = key && located.get(key);
    if (known) return known;
    const said = describe(reason);
    // An assertion that compares two values says them in full, as a diff: its own message cuts them short.
    const diff = reason instanceof Error && processError(reason).diff;
    const error = diff ? { ...said, message: describe(`${said.message}\n\n${diff}`).message } : said;
    const found = where(site ?? error.stack).then((at) => (at ? { ...error, at } : error));
    if (key) located.set(key, found);
    return found;
  }

  /**
   * The step debugger. While the page's globals say "pause after step n" and step n has started,
   * the next step that can wait does not start. Those globals arrive like any others: in the page's URL.
   */
  async function held() {
    for (;;) {
      signal.throwIfAborted();
      const after = channel.state().globals[PAUSE_AFTER];
      if (typeof after !== 'number' || last < after) return;
      await new Promise<void>((resolve) => {
        const stop = channel.onState(next);
        signal.addEventListener('abort', next, { once: true });
        function next() {
          stop();
          signal.removeEventListener('abort', next);
          resolve();
        }
      });
    }
  }

  /**
   * Runs one step and says it twice: that it started, with what was called, and how it ended.
   * `site` is where the author called it from.
   * `waits`: the step is asynchronous anyway, so the debugger can hold it before it starts.
   */
  function record<T>(name: string, args: unknown[], run: (id: number) => T, options: { site: Site; subject?: unknown; waits?: boolean }): T {
    if (options.waits) return held().then(() => record(name, args, run, { ...options, waits: false })) as T;
    signal.throwIfAborted();
    const id = ++last;
    const started = performance.now();
    const ended = () => ({ id, ms: Math.round(performance.now() - started) });
    const failed = (error: unknown) => {
      // The step is over now. What its error says comes a moment later.
      const end = ended();
      void locate(error, options.site.stack).then((error) => say({ ...end, status: 'failed', error }));
    };
    say({ id, ...(inside.length > 0 && { parent: inside.at(-1) }), name, args: args.map(encodeValue), ...('subject' in options && { subject: encodeValue(options.subject) }), status: 'running' });
    let result: T;
    try {
      result = run(id);
    } catch (error) {
      failed(error);
      throw error;
    }
    if (!isThenable(result)) {
      say({ ...ended(), status: 'passed' });
      return result;
    }
    return result.then(
      (value) => (say({ ...ended(), status: 'passed' }), value),
      (error) => {
        failed(error);
        throw error;
      },
    ) as T;
  }

  /** Stands in front of a library's object: each of its methods is a step, except those that `own` has another answer for. */
  const recorded = <T extends object>(name: string, target: T, waits: (method: string) => boolean, own: Partial<T> = {}): T =>
    new Proxy(target, {
      get(object, key, receiver) {
        if (key in own) return own[key as keyof T];
        const value = Reflect.get(object, key, receiver);
        if (typeof value !== 'function' || typeof key !== 'string') return value;
        const method = (...args: unknown[]): unknown => record(`${name}.${key}`, args, () => value.apply(object, args), { site: callerOf(method), waits: waits(key) });
        return method;
      },
    });
  // Every method of `userEvent` is asynchronous, so it can wait. `setup` makes another `userEvent`, which is stood in front of like the first.
  const user = (events: UserEvent): UserEvent => recorded('userEvent', events, () => true, { setup: (...args) => user(events.setup(...args)) });

  /** A step that other steps happen in: they are its children, and one that fails there fails the group. */
  const group = (name: string, args: unknown[], site: Site, body: () => unknown) =>
    record(
      name,
      args,
      async (id) => {
        inside.push(id);
        try {
          await body();
        } finally {
          inside.splice(inside.lastIndexOf(id), 1);
        }
      },
      { site, waits: true },
    );
  const canvas = recorded('canvas', within(context.canvasElement), (method) => method.startsWith('find'));
  const step = (label: string, body: (context: PlayContext) => unknown) => group('step', [label], callerOf(step), () => body(playing));
  const mountStory = () => record('mount', [], async () => (mount(), canvas), { site: callerOf(mountStory), waits: true });
  const playing: PlayContext = Object.assign(context, { canvas, userEvent: user(userEvent.setup()), expect: createExpect(record), step, mount: mountStory });
  return { playing, locate, group };
}
