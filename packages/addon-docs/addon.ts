import type { AddonDefinition } from 'sb/manager';

/** Docs in the manager: a page of its own, next to the story view. */
export default {
  routes: [{ id: 'docs', parent: 'root', path: 'docs/:docsId', component: './src/docs.tsx', loader: './src/docs.loader.ts' }],
} satisfies AddonDefinition;
