import react from '@vitejs/plugin-react';
import { storybook } from 'sb/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    storybook({
      stories: ['src/**/*.stories.tsx', 'src/**/*.docs.md'],
      // The last one is not a package: it is a folder outside the workspace, with no dependencies and no build.
      addons: ['sb-addon-controls', 'sb-addon-actions', 'sb-addon-interactions', 'sb-addon-docs', 'sb-addon-outline', 'sb-addon-a11y', '../outside-addon/addon.ts'],
      // A menu in the toolbar. It sets the global `theme`, which a decorator in .storybook/preview.tsx reads.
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
    }),
  ],
});
