import react from '@vitejs/plugin-react';
import { turbobook } from 'turbobook/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    turbobook({
      stories: ['src/**/*.stories.tsx', 'src/**/*.mdx'],
      // The last one is not a package: it is a folder outside the workspace, with no dependencies and no build.
      addons: ['turbobook-addon-controls', 'turbobook-addon-actions', 'turbobook-addon-interactions', 'turbobook-addon-docs', 'turbobook-addon-outline', 'turbobook-addon-a11y', '../outside-addon/addon.ts'],
      // A menu in the toolbar. It sets the global `theme`, which a decorator in .turbobook/preview.tsx reads.
      tools: [
        {
          global: 'theme',
          title: 'Theme',
          icon: 'paintbrush',
          dynamicTitle: true,
          items: [
            { value: 'light', title: 'Light', icon: 'sun' },
            { value: 'dark', title: 'Dark', icon: 'moon' },
          ],
        },
      ],
      initialGlobals: { theme: 'light' },
      // `vitest` compares every story with the picture of it that is kept next to its file, made on
      // CI's Linux. A story tagged `!screenshot` has none.
      screenshots: true,
    }),
  ],
});
