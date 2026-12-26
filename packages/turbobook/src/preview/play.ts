// What a play function gets to act on the story with: `canvas`, `userEvent`, `expect`, `step`,
// `mount`, `waitFor` and `spyOn`. Each of them says what it was asked to do, as a step of the run
// (`core/steps`). Nothing is patched for that: these are the objects the page hands out, and each
// stands in front of the library that does the work. Only a story that has a test loads this.
import { getConfig, queries, waitFor, type BoundFunctions } from '@testing-library/dom';
import { userEvent, type UserEvent } from '@testing-library/user-event';
import { restoreAllMocks, spyOn } from '@vitest/spy';
import { processError } from '@vitest/utils/error';

import {
  encodeValue,
  foldSteps,
  PAUSE_AFTER,
  reports,
  type ErrorInfo,
  type StepEntry,
} from '../shared/contracts.ts';
import { channel, report } from './channel.ts';
import { runAfterEach, type PlayContext, type Story, type StoryContext } from './csf.ts';
import { createExpect } from './expect.ts';
import { lend } from './test.ts';
import { callerOf, where, type Site } from './where.ts';

type Options = {
  /** Shows the story. Given when the play function does that itself: otherwise the story is on the page already. */
  mount?: () => Promise<void>;
  /** What an error says, as a report carries it. */
  describe: (error: unknown) => ErrorInfo;
};

const isThenable = (value: unknown): value is PromiseLike<unknown> =>
  typeof (value as PromiseLike<unknown> | null)?.then === 'function';

/**
 * The test of a story: its play function, and then the `afterEach` hooks that take a tool, however
 * the play function went. When it is over it says how it went and what its steps were, as one fact
 * (`core/test`). Resolves to the first thing that failed, and what it says.
 */
export async function play(
  story: Story,
  context: StoryContext,
  { mount, describe }: Options,
): Promise<{ error: unknown; says: ErrorInfo } | undefined> {
  const signal = context.abortSignal;
  let shown = !mount;
  const {
    playing,
    within: withinIt,
    locate,
    group,
    steps,
    settled,
  } = playContext(context, describe, async () => {
    if (!mount)
      throw new Error(
        'This story was shown before its play function ran. A play function that shows the story itself takes `mount` in its parameter: `play: async ({ mount }) => { … }`.',
      );
    await mount();
    shown = true;
  });
  let failure: { error: unknown; says: ErrorInfo } | undefined;
  /** The summary is said once: when the test is over, or when the run fails with the test under way. */
  let summed = false;
  const sum = (status: 'success' | 'error') => {
    if (summed) return;
    summed = true;
    const list = steps();
    report(reports.test, { status, count: list.length, steps: list });
  };
  // A run also fails outside its test: the story throws on a click, something is caught by nobody.
  // Its signal then has what it failed with as its reason, where a run that is replaced has an
  // `AbortError`. The test says what it had got to, before the run says that it failed.
  signal.addEventListener(
    'abort',
    () =>
      void (
        (signal.reason as { name?: string } | undefined)?.name === 'AbortError' || sum('error')
      ),
    { once: true },
  );
  const attempt = async (part: () => unknown) => {
    try {
      await part();
    } catch (error) {
      if (signal.aborted) return;
      const says = await locate(error);
      failure ??= { error, says };
    }
  };
  // What a story file imports from `turbobook/test` is this run's tools, while its test runs.
  const release = lend({ ...playing, within: withinIt });
  try {
    await attempt(() => story.play?.(playing));
    if (signal.aborted) return;
    // A play function that took `mount` and is over without the story on the page: it threw before that, or never called it.
    if (!shown) {
      const error = new Error(
        'The play function took `mount` and did not call it, so the story was never shown.',
      );
      failure ??= { error, says: describe(error) };
    } else if (story.afterEach.test.length > 0) {
      await attempt(() =>
        group('afterEach', [], {}, () => runAfterEach(story.afterEach.test, playing)),
      );
      if (signal.aborted) return;
    }
  } finally {
    release();
  }
  // What a step that failed says comes a moment after it failed. The summary has all of it.
  await settled();
  if (signal.aborted) return;
  sum(failure ? 'error' : 'success');
  return failure;
}

/**
 * Turns the context of a story into the context of its play function. `locate` is what an error of
 * that play function says, with the place in the author's file it came from. `group` is a step
 * that other steps happen in.
 */
function playContext(
  context: StoryContext,
  describe: Options['describe'],
  mount: () => Promise<void>,
) {
  // Aborted when another run takes the place of this one. The next step then throws, so a play
  // function ends at its next step and not at its last line. And it says nothing more: a late
  // word would be heard as the next run's.
  const signal = context.abortSignal;
  /** Everything this run said, for the list it ends with. */
  const said: StepEntry[] = [];
  const say = (entry: StepEntry) => {
    if (signal.aborted) return;
    said.push(entry);
    report(reports.steps, entry);
  };
  let last = 0;
  /** The `step`s the play function is inside of. */
  const inside: number[] = [];
  /** How many `waitFor` callbacks the play function is inside of. */
  let trying = 0;
  /** What steps that failed are still to say. */
  const saying: Promise<unknown>[] = [];
  // A spy made with `spyOn` is this run's: when the run is replaced, or has failed, every method is its object's own again.
  signal.addEventListener('abort', () => restoreAllMocks(), { once: true });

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
    const error = diff
      ? { ...said, message: describe(`${said.message}\n\n${diff}`).message }
      : said;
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
   * `waits`: the step is asynchronous anyway, so the debugger can hold it before it starts. It says so.
   */
  function record<T>(
    name: string,
    args: unknown[],
    run: (id: number) => T,
    options: { site: Site; subject?: unknown; waits?: boolean },
  ): T {
    // A `waitFor` tries its callback again and again. What happens in there is not a step: the `waitFor` is.
    if (trying > 0) return (signal.throwIfAborted(), run(0));
    return options.waits
      ? (held().then(() => begin(name, args, run, options)) as T)
      : begin(name, args, run, options);
  }

  function begin<T>(
    name: string,
    args: unknown[],
    run: (id: number) => T,
    options: { site: Site; subject?: unknown; waits?: boolean },
  ): T {
    signal.throwIfAborted();
    const id = ++last;
    const started = performance.now();
    const ended = () => ({ id, ms: Math.round(performance.now() - started) });
    const failed = (error: unknown) => {
      // The step is over now. What its error says comes a moment later.
      const end = ended();
      saying.push(
        locate(error, options.site.stack).then((error) => say({ ...end, status: 'failed', error })),
      );
    };
    say({
      id,
      ...(inside.length > 0 && { parent: inside.at(-1) }),
      name,
      args: args.map(encodeValue),
      ...('subject' in options && { subject: encodeValue(options.subject) }),
      ...(options.waits && { waits: true as const }),
      status: 'running',
    });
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
  const recorded = <T extends object>(
    name: string,
    target: T,
    waits: (method: string) => boolean,
    own: Partial<T> = {},
  ): T =>
    new Proxy(target, {
      get(object, key, receiver) {
        if (key in own) return own[key as keyof T];
        const value = Reflect.get(object, key, receiver);
        if (typeof value !== 'function' || typeof key !== 'string') return value;
        const method = (...args: unknown[]): unknown =>
          record(`${name}.${key}`, args, () => value.apply(object, args), {
            site: callerOf(method),
            waits: waits(key),
          });
        return method;
      },
    });
  // Every method of `userEvent` is asynchronous, so it can wait. `setup` makes another `userEvent`, which is stood in front of like the first.
  const user = (events: UserEvent): UserEvent =>
    recorded('userEvent', events, () => true, { setup: (...args) => user(events.setup(...args)) });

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
  /**
   * Testing Library's queries, each a step that is named after `name`. What they look in is asked of
   * every query, and again while a `find` waits: a whole app brings a `<body>` of its own once it is
   * shown, and another with every page it loads. So that wait watches `watched`, which stays.
   */
  const queriesOf = (
    name: string,
    element: () => HTMLElement,
    watched: () => Node = () => element().ownerDocument,
  ) => {
    const now = (method: string, args: unknown[]) =>
      (queries as Record<string, (...args: any[]) => unknown>)[method](element(), ...args);
    const find =
      (method: string) =>
      (what: unknown, options?: unknown, wait?: Parameters<typeof waitFor>[1]) =>
        waitFor(() => now(method.replace('find', 'get'), [what, options]), {
          container: watched() as HTMLElement,
          // As Testing Library says it, with what it looked in and not all that was watched.
          onTimeout: (error) =>
            Object.assign(error, {
              message: getConfig().getElementError(error.message, element()).message,
            }),
          ...wait,
        });
    const all = Object.keys(queries).map((method) => [
      method,
      method.startsWith('find') ? find(method) : (...args: unknown[]) => now(method, args),
    ]);
    return recorded(name, Object.fromEntries(all) as BoundFunctions<typeof queries>, (method) =>
      method.startsWith('find'),
    );
  };
  const canvas = queriesOf('canvas', () => context.canvasElement);
  // A menu, a tooltip or a dialog is drawn outside the story's element, on the page.
  const screen = queriesOf('screen', () => context.canvasElement.ownerDocument.body);
  /** `within` of `turbobook/test`: the story's element is the `canvas`, as in the play function's context. */
  const withinIt = (element: HTMLElement) =>
    element === context.canvasElement
      ? canvas
      : element === context.canvasElement.ownerDocument.body
        ? screen
        : queriesOf(
            'within',
            () => element,
            () => element,
          );
  const step = (label: string, body: (context: PlayContext) => unknown) =>
    group('step', [label], callerOf(step), () => body(playing));
  const mountStory = () =>
    record('mount', [], async () => (await mount(), canvas), {
      site: callerOf(mountStory),
      waits: true,
    });

  const waitForIt: typeof waitFor = (callback, options) =>
    record(
      'waitFor',
      options ? [callback, options] : [callback],
      () => {
        // The tries of this `waitFor` that are under way. A try can outlive it: Testing Library
        // gives up on a callback that is still waiting when the time is up. What that one does
        // from then on is a step again, as nothing tells it from the play function going on.
        let open = 0;
        let over = false;
        const tried = () => {
          const done = () => void (over || (trying--, open--));
          trying++;
          open++;
          let result: ReturnType<typeof callback>;
          try {
            result = callback();
          } catch (error) {
            done();
            throw error;
          }
          if (!isThenable(result)) done();
          return isThenable(result) ? Promise.resolve(result).finally(done) : result;
        };
        // When the time is up the error is the callback's own. Testing Library would add the whole page to its message.
        return waitFor(tried, { onTimeout: (error) => error, ...options }).finally(() => {
          over = true;
          trying -= open;
        });
      },
      { site: callerOf(waitForIt), waits: true },
    );

  const spyOnIt = ((...args: Parameters<typeof record>[1]) =>
    record('spyOn', args, () => (spyOn as (...args: unknown[]) => unknown)(...args), {
      site: callerOf(spyOnIt),
    })) as typeof spyOn;

  const playing: PlayContext = Object.assign(context, {
    canvas,
    screen,
    userEvent: user(userEvent.setup()),
    expect: createExpect(record),
    step,
    mount: mountStory,
    waitFor: waitForIt,
    spyOn: spyOnIt,
  });
  return {
    playing,
    within: withinIt,
    locate,
    group,
    steps: () => foldSteps(said),
    settled: () => Promise.all(saying),
  };
}
