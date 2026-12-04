import type { Addon } from 'turbobook/contracts';

/**
 * Accessibility: every story is checked with axe once it has run, and what that found is a report
 * of the run (`src/report.ts`). The check is the story page's half, `src/preview.ts`, which the
 * project's preview file lists in its `addons`. The manager's half, a panel that reads the report,
 * is not built yet.
 */
export default {
  preview: './src/preview.ts',
} satisfies Addon;
