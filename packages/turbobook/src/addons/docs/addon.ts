import type { Addon } from 'turbobook/vite';

/**
 * Docs in the manager: a page of its own, next to a story's, and the endpoint that makes its
 * article in Node. An MDX file writes the article with the blocks of `turbobook/blocks` (`blocks.ts`).
 */
export default function docs(): Addon {
  return {
    name: 'docs',
    manager: new URL('./manager.tsx', import.meta.url),
    api: new URL('./api.ts', import.meta.url),
  };
}
