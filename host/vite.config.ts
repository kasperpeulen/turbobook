import react from '@vitejs/plugin-react';
import { storybook } from 'sb/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    storybook({
      stories: ['src/**/*.stories.tsx', 'src/**/*.docs.md'],
      // The last one is not a package: it is a folder outside the workspace, with no dependencies and no build.
      addons: ['sb-addon-controls', 'sb-addon-actions', 'sb-addon-docs', '../outside-addon/addon.ts'],
    }),
  ],
});
