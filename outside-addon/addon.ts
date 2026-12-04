import type { AddonDefinition } from 'sb/manager';

/**
 * An addon from outside the workspace: this folder has no package.json, no dependencies and no
 * build. It works because the manager is linked as one graph: `react` and `sb/manager` are plain
 * imports that the link resolves to the manager's own copies, and its styles are compiled with the
 * manager's.
 */
export default {
  routes: [{ id: 'file', parent: 'story', path: 'file', title: 'File', component: './src/panel.tsx', loader: './src/panel.loader.ts' }],
} satisfies AddonDefinition;
