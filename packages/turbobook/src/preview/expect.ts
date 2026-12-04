// `expect`, as a play function gets it. The assertions are Vitest's (`@vitest/expect`: Jest's
// matchers on Chai) with Testing Library's matchers for the DOM. What is ours is the glue their
// README asks for. Only a story that plays loads this.
import * as dom from '@testing-library/jest-dom/matchers';
import type { TestingLibraryMatchers } from '@testing-library/jest-dom/matchers';
import {
  chai,
  customMatchers,
  getState,
  GLOBAL_EXPECT,
  JestAsymmetricMatchers,
  JestChaiExpect,
  JestExtend,
  setState,
  type ExpectStatic,
} from '@vitest/expect';

import { callerOf, type Site } from './where.ts';

declare module '@vitest/expect' {
  // `toBeVisible`, `toHaveTextContent` and the rest, also after `.not` and `.resolves`.
  interface Assertion<R, T> extends TestingLibraryMatchers<any, R> {}
}

export type Expect = ExpectStatic;

chai.use(JestExtend);
chai.use(JestChaiExpect);
chai.use(JestAsymmetricMatchers);

const assert = ((value: unknown, message?: string) => chai.expect(value, message)) as ExpectStatic;
Object.assign(assert, chai.expect);
// The matchers of `extend` are kept per `expect`, and found through this global.
setState({}, assert);
assert.getState = () => getState(assert);
assert.setState = (state) => setState(state, assert);
Object.defineProperty(globalThis, GLOBAL_EXPECT, {
  value: assert,
  writable: true,
  configurable: true,
});
assert.extend = (matchers) =>
  (chai.expect as unknown as { extend(expect: ExpectStatic, matchers: object): void }).extend(
    assert,
    matchers,
  );
assert.extend(customMatchers);
assert.extend(dom as never);

/** What `record` is told about an assertion: its name with the chain before it (`expect.not.toBe`), what it is about, and where it was called from. */
type RecordStep = <T>(
  name: string,
  args: unknown[],
  run: () => T,
  options: { site: Site; subject: unknown; waits: boolean },
) => T;

/**
 * An `expect` that says what it asserted. Every matcher that is called is one step, named with the
 * chain that led to it, whether it passed or threw. The assertion itself is not touched: this
 * stands in front of what `expect(value)` returns, and in front of each thing reached from there.
 */
export function createExpect(record: RecordStep): Expect {
  // `self` is what `value` was read from: a matcher is called on the assertion, not on its stand-in.
  const chained = (
    value: object,
    self: object | undefined,
    subject: unknown,
    path: string[],
  ): object => {
    const handler: ProxyHandler<object> = {
      get(target, key) {
        const next = Reflect.get(target, key, target);
        // `not`, `resolves` and `rejects` are assertions again, and a matcher is a function.
        const further =
          typeof key === 'string' && (typeof next === 'function' || next instanceof chai.Assertion);
        return further ? chained(next, target, subject, [...path, key]) : next;
      },
      apply(matcher, _, args) {
        const waits = path.includes('resolves') || path.includes('rejects');
        return record(
          ['expect', ...path].join('.'),
          args,
          () => Reflect.apply(matcher as () => unknown, self, args),
          { site: callerOf(handler.apply!), subject, waits },
        );
      },
    };
    return new Proxy(value, handler);
  };
  const expect = ((value: unknown, message?: string) =>
    chained(assert(value, message), undefined, value, [])) as Expect;
  // `expect.anything()`, `expect.objectContaining()`, `expect.extend()`: these assert nothing.
  return Object.assign(expect, assert);
}
