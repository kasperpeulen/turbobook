import type { Addon } from 'turbobook/contracts';

/**
 * Accessibility: every story is checked with axe once it has run, and what that found is a report
 * of the run (`src/report.ts`). The check is the story page's half, `src/preview.ts`, which the
 * project's preview file lists in its `addons`. The manager's half is a panel that lists what was
 * found and highlights it in the story. Its endpoint answers with what the server's last run
 * found, so a page arrives with the list, and its tab shows how many rules failed (`a11y/result`).
 */
export default {
  server: './src/api.ts',
  panels: [{ path: 'accessibility', title: 'Accessibility', route: './src/panel.tsx', fact: 'a11y/result' }],
  preview: './src/preview.ts',
} satisfies Addon;
