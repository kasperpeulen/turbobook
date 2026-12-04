import type { Addon } from 'turbobook/contracts';

/** Docs in the manager: a page of its own, next to a story's, and the endpoint that gives it its article. */
export default {
  server: './src/api.ts',
  pages: [{ path: 'docs/$docsId', route: './src/docs.tsx' }],
} satisfies Addon;
