import type { AddonDefinition } from 'sb/manager';

/** The Actions panel: a log of the calls the story made to its action args. */
export default {
  routes: [{ id: 'actions', parent: 'story', path: 'actions', title: 'Actions', component: './src/panel.tsx', loader: './src/panel.loader.ts' }],
} satisfies AddonDefinition;
