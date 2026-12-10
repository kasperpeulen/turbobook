import type { Addon } from 'turbobook/vite';

import api from './src/api.ts';

/**
 * Accessibility: every story is checked with axe once it has run, and what that found is a report
 * of the run, `a11y/result` (`src/report.ts`). The check is its preview entry,
 * `@turbobook/addon-a11y/preview`, which a preview file imports and lists in its `addons`. Its
 * manager entry is a panel that lists what was found and highlights it in the story. Its endpoint
 * answers with what the server's last run found, so a page arrives with the list.
 */
export default function a11y(): Addon {
  return { name: 'a11y', manager: new URL('./src/manager.tsx', import.meta.url), api };
}
