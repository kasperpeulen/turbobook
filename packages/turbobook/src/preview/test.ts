// What a story file imports as `turbobook/test`: Storybook's `storybook/test`, so a play function
// written for Storybook moves over by changing its import. `fn` is a spy. The rest are the tools a
// play function also gets in its context (`play.ts`): imported, each one is the tool of the play
// function that is running, so it reports its steps to that run. Nothing of the libraries behind
// them is in this module: a story that does not play loads none of it.
import { fn as spy, type Mock, type Procedure } from '@vitest/spy';

import { actionCalls } from '../shared/actions.ts';
import type { Json } from '../shared/contracts.ts';
import { report } from './channel.ts';
import type { PlayContext } from './csf.ts';

export type { Mock } from '@vitest/spy';

/** The tools of the play function that is running: its context's, and `within` for any element. */
export type Tools = Pick<PlayContext, 'expect' | 'userEvent' | 'waitFor' | 'spyOn' | 'screen'> & {
  within: (element: HTMLElement) => PlayContext['canvas'];
};

/** What a tool is while no play function runs: something that says so when it is used. */
const outside = <K extends keyof Tools>(name: K): Tools[K] => {
  const say = () => {
    throw new Error(
      `\`${name}\` of turbobook/test is the tool of a play function, and none is running. Use it inside \`play\` or an \`afterEach\`.`,
    );
  };
  return new Proxy(say, { get: say }) as unknown as Tools[K];
};

/** The tools while no play function runs. */
const idle: Tools = {
  expect: outside('expect'),
  userEvent: outside('userEvent'),
  within: outside('within'),
  screen: outside('screen'),
  waitFor: outside('waitFor'),
  spyOn: outside('spyOn'),
};

// Each is the tool of the play function that is running. They are bindings that change: a module
// that imports one sees the tool of the run, and its call has no frame of this module in between,
// so a step still says the line of the author's file it was called from.
/** Vitest's `expect`, with Testing Library's matchers for the DOM. Each assertion is a step. */
export let expect = idle.expect;
/** Testing Library's `userEvent`, set up for the run. Each event is a step. */
export let userEvent = idle.userEvent;
/** Testing Library's queries, bound to an element: `within(canvasElement)` is the play function's `canvas`. */
export let within = idle.within;
/** Testing Library's queries, bound to the whole page. */
export let screen = idle.screen;
/** Testing Library's `waitFor`, as one step. */
export let waitFor = idle.waitFor;
/** Vitest's `spyOn`, for this run: when the story goes, the method is the object's own again. */
export let spyOn = idle.spyOn;

let running = idle;
function take(tools: Tools) {
  running = tools;
  ({ expect, userEvent, within, screen, waitFor, spyOn } = tools);
}

/**
 * Makes these the tools of the play function that is running, until the function it returns is
 * called (`play.ts`, for a play function and its `afterEach` hooks). A run that takes the place of
 * another lends its own: what the one before still does after that is the new run's.
 */
export function lend(tools: Tools): () => void {
  take(tools);
  return () => void (running === tools && take(idle));
}

/**
 * A spy: Vitest's own, so `expect(args.onSave).toHaveBeenCalledWith(…)` works on it. Every call
 * is also reported to the Actions panel, under the name of the arg the spy is passed as.
 */
export function fn<T extends Procedure = Procedure>(implementation?: T): Mock<T> {
  const mock = spy(implementation).mockName('fn');
  return new Proxy(mock, {
    apply(target, self, args) {
      report(actionCalls, {
        name: mock.getMockName(),
        args: args.map((arg) => serialize(arg)),
        at: Date.now(),
      });
      return Reflect.apply(target, self, args);
    },
  });
}

/** Turns a call argument into something `postMessage` can carry and a log can show. */
function serialize(value: unknown, depth = 0): Json {
  if (typeof value === 'function') return `ƒ ${value.name || 'anonymous'}()`;
  if (typeof value === 'bigint' || typeof value === 'symbol') return String(value);
  if (value === null || typeof value !== 'object') return (value ?? null) as Json;
  if (value instanceof Element) {
    const classes =
      typeof value.className === 'string' && value.className
        ? `.${value.className.split(/\s+/).join('.')}`
        : '';
    return `<${value.tagName.toLowerCase()}${value.id ? `#${value.id}` : ''}${classes}>`;
  }
  // React's synthetic events and DOM events: what was done, and to what.
  if ('type' in value && 'target' in value && ('nativeEvent' in value || value instanceof Event)) {
    return { event: String(value.type), target: serialize(value.target, depth + 1) };
  }
  if (depth >= 3) return Array.isArray(value) ? `Array(${value.length})` : '{…}';
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => serialize(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value)
      .slice(0, 50)
      .map(([key, item]) => [key, serialize(item, depth + 1)]),
  );
}
