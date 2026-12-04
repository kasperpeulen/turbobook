import type { Addon } from 'turbobook/contracts';

/**
 * The Interactions panel: the steps of a story's test, as they happen, and a debugger to walk
 * through them. Its endpoint answers with the steps of the last run the server kept, so a page
 * arrives with the list. Its tab shows how that run went (`core/test`).
 */
export default {
  server: './api.ts',
  panels: [{ path: 'interactions', title: 'Interactions', route: './panel.tsx', fact: 'core/test' }],
} satisfies Addon;
