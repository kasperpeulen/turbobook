import type { Addon } from 'turbobook/contracts';

/** The Actions panel: a log of the calls the story made to its action args. It has no endpoint of its own. */
export default {
  panels: [{ path: 'actions', title: 'Actions', route: './src/panel.tsx' }],
} satisfies Addon;
