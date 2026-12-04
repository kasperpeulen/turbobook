import type { Addon } from 'turbobook/contracts';

/**
 * Docs in the manager: a page of its own, next to a story's, the endpoint that gives it its
 * article, and the blocks an MDX file writes that article with.
 */
export default {
  server: './src/api.ts',
  pages: [{ path: 'docs/$docsId', route: './src/docs.tsx' }],
  blocks: './src/blocks.ts',
} satisfies Addon;
