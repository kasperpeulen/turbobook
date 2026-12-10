import type { Addon } from 'turbobook/vite';

import api from './src/api.ts';

/**
 * An addon of the project itself: a folder in it, not a package, with no build. `vite.config.ts`
 * imports this file by its path, and its imports are found from the project, as every other file of
 * the project finds them. Its endpoints are imported here, so a change to them is a change to the
 * config: the dev server starts again. Its manager entry is named by address, because it is the
 * manager's code; its preview entry is imported by the preview file that lists it.
 */
export default function file(): Addon {
  return { name: 'file', manager: new URL('./src/manager.tsx', import.meta.url), api };
}
