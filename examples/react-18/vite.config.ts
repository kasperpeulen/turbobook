import a11y from '@turbobook/addon-a11y';
import measure from '@turbobook/addon-measure';
import outline from '@turbobook/addon-outline';
import react from '@vitejs/plugin-react';
import { turbobook } from 'turbobook/vite';
import { defineConfig } from 'vite';

// The host's own addon, from its folder: not a package. Its imports are found from the host.
import file from '../../host/addons/file/addon.ts';

// A React 18 app. Its Turbobook shows the host's example and fixture stories, which are written for
// any React, next to one of its own: the story pages render them with this app's React 18, while
// the manager and its panels run on the manager's React 19.
export default defineConfig({
  // `react` and `react-dom` are this app's, also for a file outside it (the host's stories, and
  // `@turbobook/react`, which in this workspace is a link and would find React 19 next to itself).
  resolve: { dedupe: ['react', 'react-dom'] },
  plugins: [
    react(),
    turbobook({
      // The host's docs pages, but for the one that shows a docs component of the host's manager file: this app has its own copy.
      stories: [
        '../../host/src/stories/*.stories.tsx',
        '../../host/src/stories/{Header,Notice}.mdx',
        'src/**/*.stories.tsx',
        'src/**/*.mdx',
      ],
      addons: [measure(), outline(), a11y(), file()],
    }),
  ],
});
