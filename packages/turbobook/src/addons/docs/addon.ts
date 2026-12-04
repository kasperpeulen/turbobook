import type { Addon } from 'turbobook/contracts';

/**
 * Docs in the manager: a page of its own, next to a story's, the endpoint that gives it its
 * article, and the blocks an MDX file writes that article with.
 */
export default {
  server: './api.ts',
  pages: [{ path: 'docs/$docsId', route: './docs.tsx' }],
  blocks: './blocks.ts',
} satisfies Addon;
