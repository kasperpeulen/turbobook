import type { Addon } from 'turbobook/contracts';

/**
 * Docs in the manager: a page of its own, next to a story's, and the endpoint that gives it its
 * article. The blocks an MDX file writes that article with are `turbobook/blocks` (`blocks.ts`).
 */
export default {
  server: './api.ts',
  pages: [{ path: 'docs/$docsId', route: './docs.tsx' }],
} satisfies Addon;
