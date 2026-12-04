import type { Addon } from 'turbobook/vite';

/** The Actions panel: a log of the calls the story made to its action args. It has no endpoint of its own. */
export default function actions(): Addon {
  return { name: 'actions', manager: new URL('./manager.tsx', import.meta.url) };
}
