import type { AddonDefinition } from 'sb/manager';

/** The Controls panel: a route under the story, with a server data function and a component. */
export default {
  routes: [{ id: 'controls', parent: 'story', path: 'controls', title: 'Controls', component: './src/panel.tsx', loader: './src/panel.loader.ts' }],
} satisfies AddonDefinition;
