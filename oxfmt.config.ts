import { defineConfig } from 'oxfmt';

export default defineConfig({
  singleQuote: true,
  sortImports: true,
  // Records of what was measured and photographed keep the form of their day (AGENTS.md).
  ignorePatterns: ['tools/results', 'shots'],
});
