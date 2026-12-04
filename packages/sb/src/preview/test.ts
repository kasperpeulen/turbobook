import { actionCalls } from '../shared/actions.ts';
import type { Json } from '../shared/contracts.ts';
import { report } from './channel.ts';

type AnyFunction = (...args: any[]) => any;
export type ActionFunction<T extends AnyFunction = AnyFunction> = T & { isAction: true; actionName?: string };

/** A function arg whose calls are reported to the manager. The story's arg key becomes its name. */
export function fn<T extends AnyFunction>(implementation?: T): ActionFunction<T> {
  const action = ((...args: unknown[]) => {
    report(actionCalls, { name: action.actionName ?? 'fn', args: args.map((arg) => serialize(arg)), at: Date.now() });
    return implementation?.(...args);
  }) as ActionFunction<T>;
  action.isAction = true;
  return action;
}

/** Turns a call argument into something `postMessage` can carry and a log can show. */
function serialize(value: unknown, depth = 0): Json {
  if (typeof value === 'function') return `ƒ ${value.name || 'anonymous'}()`;
  if (typeof value === 'bigint' || typeof value === 'symbol') return String(value);
  if (value === null || typeof value !== 'object') return (value ?? null) as Json;
  if (value instanceof Element) {
    const classes = typeof value.className === 'string' && value.className ? `.${value.className.split(/\s+/).join('.')}` : '';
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
