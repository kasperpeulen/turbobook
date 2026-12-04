import type { Addon } from 'turbobook/vite';

/**
 * The Interactions panel: the steps of a story's test, as they happen, and a debugger to walk
 * through them. Its endpoint answers with the steps of the last run the server kept, so a page
 * arrives with the list.
 */
export default function interactions(): Addon {
  return {
    name: 'interactions',
    manager: new URL('./manager.tsx', import.meta.url),
    api: new URL('./api.ts', import.meta.url),
  };
}
