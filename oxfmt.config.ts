import { defineConfig } from 'oxfmt';

export default defineConfig({
  singleQuote: true,
  sortImports: true,
  // Records of what was measured and photographed keep the form of their day (AGENTS.md).
  // And Storybook's own sources, copied as they are (examples/storybook-ui/README.md).
  ignorePatterns: [
    'tools/results',
    'shots',
    'examples/storybook-ui/core',
    'examples/storybook-ui/addons',
  ],
});
