// "Reload story": the toolbar asks, and the canvas has its frame run the story again. The count is all there is.
import { useSyncExternalStore } from 'react';

let count = 0;
const listeners = new Set<() => void>();

export function rerun() {
  count++;
  for (const listener of listeners) listener();
}

/** How often a rerun was asked for. A canvas hands it to its frame. */
export const useReruns = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => count,
    () => 0,
  );
