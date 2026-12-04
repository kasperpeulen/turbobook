// What a play function gets to act on the story with: `canvas`, `userEvent`, `expect`, `step` and
// `mount`. Each of them says what it was asked to do, as a step of the run (`core/steps`). Nothing
// is patched for that: these are the objects the page hands out, and each stands in front of the
// library that does the work. Only a story that plays loads this.
import { within } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';

import { encodeValue, PAUSE_AFTER, reports, type ErrorInfo, type StepEntry } from '../shared/contracts.ts';
import { channel, report } from './channel.ts';
import type { PlayContext, Story, StoryContext } from './csf.ts';
import { createExpect } from './expect.ts';
import { takesMount } from './takes-mount.ts';
import { callerOf, where, type Site } from './where.ts';

type Options = {
  /** Shows the story, or throws what it threw while rendering. The page's own business. */
  mount: () => void;
  /** What an error says, as a report carries it. */
  describe: (error: unknown) => ErrorInfo;
};

const isThenable = (value: unknown): value is PromiseLike<unknown> => typeof (value as PromiseLike<unknown> | null)?.then === 'function';

/**
 * What a story does once it can be shown: it is shown, its play function runs, and then its
 * `afterEach` hooks, however the play function went. A play function that takes `mount` goes first
 * and shows the story itself. Resolves to the first thing that failed, with what it says.
 */
export async function play(story: Story, context: StoryContext, { mount, describe }: Options): Promise<{ error: unknown; told?: Promise<ErrorInfo> } | undefined> {
  const signal = context.abortSignal;
  const mountsItself = Boolean(story.play && takesMount(story.play));
  let mounted = false;
  const show = () => {
    if (mounted) return;
    mount();
    mounted = true;
  };
  if (!mountsItself) show();
  const { playing, locate } = playContext(context, {
    describe,
    mount() {
      if (!mountsItself) throw new Error('This story was shown before its play function ran. A play function that shows the story itself takes `mount` in its parameter: `play: async ({ mount }) => { … }`.');
      show();
    },
  });
  let failure: { error: unknown; told: Promise<ErrorInfo> } | undefined;
  const attempt = async (part: () => unknown) => {
    try {
      await part();
    } catch (error) {
      if (signal.aborted) return;
      failure ??= { error, told: locate(error) };
      // What no step threw, the play function threw itself. The run goes on once the step that failed has said so.
      await failure.told;
    }
  };
  await attempt(() => story.play?.(playing));
  if (signal.aborted) return;
  // A play function that took `mount` and is over without the story on the page: it threw before that, or never called it.
  if (!mounted) return failure ?? { error: new Error('The play function took `mount` and did not call it, so the story was never shown.') };
  await attempt(() => story.afterEach(playing));
  return failure;
}

/**
 * Turns the context of a story into the context of its play function. `locate` is what an error of
 * that play function says, with the place in the author's file it came from.
 */
function playContext(context: StoryContext, { mount, describe }: Options): { playing: PlayContext; locate: (error: unknown) => Promise<ErrorInfo> } {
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
    const error = describe(reason);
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
    const failed = (error: unknown) => void locate(error, options.site.stack).then((error) => say({ ...ended(), status: 'failed', error }));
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

  /** Stands in front of a library's object: each of its methods is a step. */
  const recorded = <T extends object>(name: string, target: T, waits: (method: string) => boolean): T =>
    new Proxy(target, {
      get(object, key, receiver) {
        const value = Reflect.get(object, key, receiver);
        if (typeof value !== 'function' || typeof key !== 'string') return value;
        const method = (...args: unknown[]): unknown => record(`${name}.${key}`, args, () => value.apply(object, args), { site: callerOf(method), waits: waits(key) });
        return method;
      },
    });

  const canvas = recorded('canvas', within(context.canvasElement), (method) => method.startsWith('find'));
  /** A group with a name. What happens in `body` is inside it, and a step that fails there fails the group. */
  const step = (label: string, body: (context: PlayContext) => unknown) =>
    record(
      'step',
      [label],
      async (id) => {
        inside.push(id);
        try {
          await body(playing);
        } finally {
          inside.splice(inside.lastIndexOf(id), 1);
        }
      },
      { site: callerOf(step), waits: true },
    );
  const mountStory = () => record('mount', [], async () => (mount(), canvas), { site: callerOf(mountStory), waits: true });
  const playing: PlayContext = Object.assign(context, {
    canvas,
    // Every method of `userEvent` is asynchronous, except the one that makes another `userEvent`.
    userEvent: recorded('userEvent', userEvent.setup(), (method) => method !== 'setup'),
    expect: createExpect(record),
    step,
    mount: mountStory,
  });
  return { playing, locate };
}
