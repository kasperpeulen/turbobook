// What a play function gets to act on the story with. Only a story that has one loads this.
import { within } from '@testing-library/dom';
import { userEvent } from '@testing-library/user-event';

/** After the run was told to stop, the next call throws: a play function ends at its next step, not at its last. */
const stopping = <T extends object>(target: T, signal: AbortSignal): T =>
  new Proxy(target, {
    get(object, key, receiver) {
      const value = Reflect.get(object, key, receiver);
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) => {
        signal.throwIfAborted();
        return value.apply(object, args);
      };
    },
  });

export const playTools = (element: HTMLElement, signal: AbortSignal) => ({
  canvas: within(element),
  userEvent: stopping(userEvent.setup(), signal),
});
