import { defineConfig } from 'oxfmt';

export default defineConfig({
  singleQuote: true,
  sortImports: true,
  // Records of what was measured and photographed keep the form of their day (AGENTS.md).
  // And a route tree is as TanStack Router writes it.
  ignorePatterns: ['tools/results', 'shots', '**/routeTree.gen.ts'],
});
