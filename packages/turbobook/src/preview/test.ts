import { fn as spy, type Mock, type Procedure } from '@vitest/spy';

import { actionCalls } from '../shared/actions.ts';
import type { Json } from '../shared/contracts.ts';
import { report } from './channel.ts';

export type { Mock } from '@vitest/spy';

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
