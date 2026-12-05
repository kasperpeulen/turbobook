import tailwindcss from '@tailwindcss/vite';
import a11y from '@turbobook/addon-a11y';
import outline from '@turbobook/addon-outline';
import react from '@vitejs/plugin-react';
import { turbobook } from 'turbobook/vite';
import { defineConfig } from 'vite';

// Not a package: a folder outside the workspace, with no dependencies and no build.
import file from '../outside-addon/addon.ts';
import format from '../oxfmt.config.ts';

export default defineConfig({
  // A story of a package is shown with this project's React, whichever React that package would find by itself.
  resolve: { dedupe: ['react', 'react-dom'] },
  plugins: [
    react(),
    // The manager's stylesheet is Tailwind. A story of one of its parts has it compiled by the project, as the link does for the product.
    tailwindcss(),
    turbobook({
      // The one Turbobook of this repository. The order here is the order of the sidebar: the
      // shadcn/ui components, the manager's own parts and its panels, then the app's examples and fixtures.
      stories: [
        '../packages/turbobook/src/manager/components/ui/*.stories.tsx',
        '../packages/*/src/**/*.stories.tsx',
        'src/**/*.stories.tsx',
        'src/**/*.mdx',
      ],
      // Each addon is an imported function, and each is listed once more in .turbobook/preview.tsx.
      // Controls, Actions, Interactions and Docs are core: nothing is listed for them.
      addons: [outline(), a11y(), file()],
      // `vitest` compares every story with the picture of it that is kept next to its file, made on
      // CI's Linux. A story tagged `!screenshot` has none.
      screenshots: true,
      // The code of a story is written as the repository formats its own.
      format,
    }),
  ],
});
