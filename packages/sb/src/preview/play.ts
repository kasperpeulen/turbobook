// What a play function gets to act on the story with: `canvas`, `within`, `userEvent`, `expect`,
// `step`, `mount`, `waitFor` and `spyOn`. Each of them says what it was asked to do, as a step of the run
// (`core/steps`). Nothing is patched for that: these are the objects the page hands out, and each
// stands in front of the library that does the work. Only a story that has a test loads this.
import { waitFor, within } from '@testing-library/dom';
import { userEvent, type UserEvent } from '@testing-library/user-event';
import { restoreAllMocks, spyOn } from '@vitest/spy';
import { processError } from '@vitest/utils/error';
import { computeAccessibleName } from 'dom-accessibility-api';

import { encodeBrief, foldSteps, holdOf, reports, STEP_BRIEF, type ErrorInfo, type StepEntry } from '../shared/contracts.ts';
import { channel, report } from './channel.ts';
import { runAfterEach, type PlayContext, type Story, type StoryContext } from './csf.ts';
import { createExpect } from './expect.ts';
import { callerOf, where, type Site } from './where.ts';

type Options = {
  /** Shows the story. Given when the play function does that itself: otherwise the story is on the page already. */
  mount?: () => void;
  /** What an error says, as a report carries it. */
  describe: (error: unknown) => ErrorInfo;
};

const isThenable = (value: unknown): value is PromiseLike<unknown> => typeof (value as PromiseLike<unknown> | null)?.then === 'function';
const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null;

/** An element as a person would name it: its tag and its accessible name, `button "Subscribe"`. One without such a name is named by its selector. */
function nameOf(element: Element) {
  const name = computeAccessibleName(element);
  if (name) return `${element.localName} ${JSON.stringify(name.length > STEP_BRIEF.characters ? `${name.slice(0, STEP_BRIEF.characters)}…` : name)}`;
}
/** What a step keeps of a value it was called with: about a line of it. */
const keep = (value: unknown) => encodeBrief(value, { ...STEP_BRIEF, element: nameOf });

/**
 * The test of a story: its play function, and then the `afterEach` hooks that take a tool, however
 * the play function went. When it is over it says how it went and what its steps were, as one fact
 * (`core/test`). Resolves to the first thing that failed, and what it says.
 */
export async function play(story: Story, context: StoryContext, { mount, describe }: Options): Promise<{ error: unknown; says: ErrorInfo } | undefined> {
  const signal = context.abortSignal;
  let shown = !mount;
  const { playing, locate, group, steps, settled } = playContext(context, describe, () => {
    if (!mount) throw new Error('This story was shown before its play function ran. A play function that shows the story itself takes `mount` in its parameter: `play: async ({ mount }) => { … }`.');
    mount();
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
  signal.addEventListener('abort', () => void ((signal.reason as { name?: string } | undefined)?.name === 'AbortError' || sum('error')), { once: true });
  const attempt = async (part: () => unknown) => {
    try {
      await part();
    } catch (error) {
      if (signal.aborted) return;
      const says = await locate(error);
      failure ??= { error, says };
    }
  };
  await attempt(() => story.play?.(playing));
  if (signal.aborted) return;
  // A play function that took `mount` and is over without the story on the page: it threw before that, or never called it.
  if (!shown) {
    const error = new Error('The play function took `mount` and did not call it, so the story was never shown.');
    failure ??= { error, says: describe(error) };
  } else if (story.afterEach.test.length > 0) {
    await attempt(() => group('afterEach', [], {}, () => runAfterEach(story.afterEach.test, playing)));
    if (signal.aborted) return;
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
function playContext(context: StoryContext, describe: Options['describe'], mount: () => void) {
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
  /** The `waitFor`s whose callback is being tried at this moment. */
  const trying = new Set<object>();
  /** The errors a step has said. */
  const blamed = new WeakSet<object>();
  /** What steps that failed are still to say. */
  const saying: Promise<unknown>[] = [];
  // A spy made with `spyOn` is this run's: when the run is replaced, or has failed, every method is its object's own again.
  signal.addEventListener('abort', () => restoreAllMocks(), { once: true });

  /**
   * Where an error came from: the call that threw it (`site` is the stack of that call), or else
   * where the error itself was made. Asked once per error, so the step that failed and the run
   * that failed with it say the same, in that order.
   */
  const located = new WeakMap<object, Promise<ErrorInfo>>();
  function locate(reason: unknown, site?: string): Promise<ErrorInfo> {
    const known = isObject(reason) && located.get(reason);
    if (known) return known;
    const said = describe(reason);
    // An assertion that compares two values says them in full, as a diff: its own message cuts them short.
    const diff = reason instanceof Error && processError(reason).diff;
    const error = diff ? { ...said, message: describe(`${said.message}\n\n${diff}`).message } : said;
    const found = where(site ?? error.stack).then((at) => (at ? { ...error, at } : error));
    if (isObject(reason)) located.set(reason, found);
    return found;
  }

  /**
   * The step debugger. Where to hold is in the page's state (`holdOf`), which arrives like the
   * rest of it: in the page's URL. A step that can wait is held for as long as that state does not
   * let it start.
   */
  const holds = (id: number) => {
    const after = holdOf(channel.state());
    return after !== undefined && id > after;
  };
  /** Resolves when the page's state lets step `id` start. Rejects when the run is over before that: replaced, or failed. */
  const released = (id: number) =>
    new Promise<void>((resolve, reject) => {
      const look = () => {
        if (!signal.aborted && holds(id)) return;
        stop();
        signal.removeEventListener('abort', look);
        if (signal.aborted) reject(signal.reason);
        else resolve();
      };
      const stop = channel.onState(look);
      signal.addEventListener('abort', look);
    });

  /**
   * A call of a tool is a step: it says what was called, runs, and says how that ended. `site` is
   * where the author called it from. `waits`: the step is asynchronous anyway, so the debugger can
   * hold it. Such a step says that it is held, and starts when it is let go.
   */
  function record<T>(name: string, args: unknown[], body: (id: number) => T, { site, waits, ...on }: { site: Site; subject?: unknown; waits?: boolean }): T {
    signal.throwIfAborted();
    // A `waitFor` tries its callback again and again. What happens in there is not a step: the `waitFor` is.
    if (trying.size > 0) return body(0);
    const id = ++last;
    const call = { id, ...(inside.length > 0 && { parent: inside.at(-1) }), name, args: args.map(keep), ...('subject' in on && { subject: keep(on.subject) }), ...(waits && { waits: true as const }) };
    if (!waits || !holds(id)) {
      say({ ...call, status: 'running' });
      return run(id, site, body);
    }
    say({ ...call, status: 'held' });
    return released(id).then(() => {
      say({ id, status: 'running' });
      return run(id, site, body);
    }) as T;
  }

  /** Runs a step that has started, and says how it ended. */
  function run<T>(id: number, site: Site, body: (id: number) => T): T {
    const started = performance.now();
    const end = () => ({ id, ms: Math.round(performance.now() - started) });
    const passed = <Value>(value: Value) => (say({ ...end(), status: 'passed' }), value);
    const failed = (error: unknown): never => {
      const entry = { ...end(), status: 'failed' as const };
      // An error is said once, by the step that threw it: a group that fails with it says only that it failed.
      // What the error says comes a moment after the step is over.
      if (isObject(error) && blamed.has(error)) say(entry);
      else saying.push(locate(error, site.stack).then((error) => say({ ...entry, error })));
      if (isObject(error)) blamed.add(error);
      throw error;
    };
    let result: T;
    try {
      result = body(id);
    } catch (error) {
      return failed(error);
    }
    return isThenable(result) ? (result.then(passed, failed) as T) : passed(result);
  }

  /** Stands in front of a library's object: each of its methods is a step, except those that `own` has another answer for. */
  const recorded = <T extends object>(target: T, { name, waits, own = {}, ...on }: { name: string; waits: (method: string) => boolean; own?: Partial<T>; subject?: unknown }): T =>
    new Proxy(target, {
      get(object, key, receiver) {
        if (key in own) return own[key as keyof T];
        const value = Reflect.get(object, key, receiver);
        if (typeof value !== 'function' || typeof key !== 'string') return value;
        const method = (...args: unknown[]): unknown => record(`${name}.${key}`, args, () => value.apply(object, args), { ...on, site: callerOf(method), waits: waits(key) });
        return method;
      },
    });
  // Every method of `userEvent` is asynchronous, so it can wait. `setup` makes another `userEvent`, which is stood in front of like the first.
  const user = (events: UserEvent): UserEvent => recorded(events, { name: 'userEvent', waits: () => true, own: { setup: (...args) => user(events.setup(...args)) } });
  /** Testing Library's queries, looking in `element`. Only a `findBy` query is asynchronous. */
  const queries = (element: HTMLElement, said: { name: string; subject?: unknown }) => recorded(within(element), { ...said, waits: (method) => method.startsWith('find') });
  const canvas = queries(context.canvasElement, { name: 'canvas' });
  // Reads as it was written: `within(<div "Settings">).getByRole("button")`.
  const withinIt = (element: HTMLElement) => queries(element, { name: 'within', subject: element });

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
  const step = (label: string, body: (context: PlayContext) => unknown) => group('step', [label], callerOf(step), () => body(playing));
  const mountStory = () => record('mount', [], async () => (mount(), canvas), { site: callerOf(mountStory), waits: true });

  const waitForIt: typeof waitFor = (callback, options) =>
    record(
      'waitFor',
      options ? [callback, options] : [callback],
      () => {
        // This `waitFor`, for as long as a try of its callback is under way. Testing Library makes
        // one try at a time, and gives up on a try that is still waiting when the time is up: what
        // that one does from then on is a step again, as nothing tells it from the play function going on.
        const self = {};
        const tried = () => {
          trying.add(self);
          const over = () => void trying.delete(self);
          let result: ReturnType<typeof callback> | undefined;
          try {
            result = callback();
          } finally {
            if (!isThenable(result)) over();
          }
          return isThenable(result) ? Promise.resolve(result).finally(over) : result;
        };
        // When the time is up the error is the callback's own. Testing Library would add the whole page to its message.
        return waitFor(tried, { onTimeout: (error) => error, ...options }).finally(() => trying.delete(self));
      },
      { site: callerOf(waitForIt), waits: true },
    );

  const spyOnIt = ((...args: Parameters<typeof record>[1]) => record('spyOn', args, () => (spyOn as (...args: unknown[]) => unknown)(...args), { site: callerOf(spyOnIt) })) as typeof spyOn;

  const playing: PlayContext = Object.assign(context, { canvas, within: withinIt, userEvent: user(userEvent.setup()), expect: createExpect(record), step, mount: mountStory, waitFor: waitForIt, spyOn: spyOnIt });
  return { playing, locate, group, steps: () => foldSteps(said), settled: () => Promise.all(saying) };
}
