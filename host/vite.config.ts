import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { turbobook } from 'turbobook/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // The packages whose stories are shown here have no React of their own: on a story page they get this project's.
  resolve: { dedupe: ['react', 'react-dom'] },
  plugins: [
    react(),
    // The manager's stylesheet is Tailwind. A story of one of its parts has it compiled by the project, as the link does for the product.
    tailwindcss(),
    turbobook({
      // The one Turbobook of this repository. The order here is the order of the sidebar: the
      // shadcn/ui components, the manager's own parts and the panels of the addons, then the app's examples and fixtures.
      stories: ['../packages/turbobook/src/manager/components/ui/*.stories.tsx', '../packages/*/src/**/*.stories.tsx', 'src/**/*.stories.tsx', 'src/**/*.docs.md'],
      // The last one is not a package: it is a folder outside the workspace, with no dependencies and no build.
      addons: ['turbobook-addon-controls', 'turbobook-addon-actions', 'turbobook-addon-interactions', 'turbobook-addon-docs', 'turbobook-addon-outline', 'turbobook-addon-a11y', '../outside-addon/addon.ts'],
      // A menu in the toolbar. It sets the global `theme`, which a decorator in a preview file reads.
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
      // This project has stories that fail on purpose, so its build goes on when a story fails.
      run: process.env.TURBOBOOK_RUN === '0' ? false : { required: process.env.TURBOBOOK_REQUIRED === '1' },
      // `vitest` compares every story with the picture of it that is kept next to its file.
      screenshots: true,
    }),
  ],
});
