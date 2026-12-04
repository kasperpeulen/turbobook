// The pages this browser opened last. Only the search field shows them, and only once it has
// focus, so they are not part of any first paint and can live in local storage.
import { useMemo, useSyncExternalStore } from 'react';

const KEY = 'turbobook:recent';
const LIMIT = 8;
const listeners = new Set<() => void>();

function read() {
  try {
    return localStorage.getItem(KEY) ?? '[]';
  } catch {
    // Storage can be switched off. Then nothing is remembered.
    return '[]';
  }
}

function write(ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {}
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab of the same Turbobook.
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function parse(stored: string): string[] {
  try {
    const ids: unknown = JSON.parse(stored);
    return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** The ids of the pages opened last, newest first. */
export function useRecent(): string[] {
  // The server knows of none, and neither does the first render in the browser: nothing shows them yet.
  const stored = useSyncExternalStore(subscribe, read, () => '[]');
  return useMemo(() => parse(stored), [stored]);
}

export const addRecent = (id: string) =>
  write([id, ...parse(read()).filter((other) => other !== id)].slice(0, LIMIT));
export const clearRecent = () => write([]);
