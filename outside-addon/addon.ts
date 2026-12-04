import type { Addon } from 'turbobook/vite';

/**
 * An addon from outside the workspace: this folder has no package.json, no dependencies, no build,
 * and no `node_modules` anywhere above it. This file is what Node runs, so it imports types only,
 * which leave nothing behind. Its other files are plain imports of `react` and `turbobook/*`:
 *   the manager entry   linked with the manager as one graph, which has those copies
 *   the endpoints       loaded through Vite's module runner, which finds every package from the project
 *   the preview entry   in the project's own Vite graph, which finds them from the project too
 */
export default function file(): Addon {
  return {
    name: 'file',
    manager: new URL('./src/manager.tsx', import.meta.url),
    api: new URL('./src/api.ts', import.meta.url),
    preview: new URL('./src/preview.ts', import.meta.url),
  };
}
