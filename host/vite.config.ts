import react from '@vitejs/plugin-react';
import { storybook } from 'sb/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    storybook({
      stories: ['src/**/*.stories.tsx', 'src/**/*.docs.md'],
      addons: ['sb-addon-controls', 'sb-addon-actions', 'sb-addon-docs'],
    }),
  ],
});
