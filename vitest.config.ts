import { defineConfig } from 'vitest/config';

// The unit tests: no browser page, no project. Stories are not run here.
export default defineConfig({
  test: { include: ['packages/**/*.test.ts'] },
});
