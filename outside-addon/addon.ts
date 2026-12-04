import type { Addon } from 'turbobook/contracts';

/**
 * An addon from outside the workspace: this folder has no package.json, no dependencies and no
 * build. It works because the manager is linked as one graph: `react`, `turbobook/manager` and `turbobook/server`
 * are plain imports that the link resolves to the manager's own copies, and its styles are
 * compiled with the manager's.
 */
export default {
  server: './src/api.ts',
  panels: [{ path: 'file', title: 'File', route: './src/panel.tsx' }],
} satisfies Addon;
