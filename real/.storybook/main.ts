// The real Storybook, built from the host's own story files and docs pages, so that both sides of
// the comparison show the same. A story file imports three things that name the prototype: its
// preview file, the prototype's test module, and what a story asks of its page. A docs page imports
// a fourth: the prototype's blocks. Here all resolve to this Storybook's own.
import { fileURLToPath } from 'node:url';

import { defineMain } from '@storybook/react-vite/node';
import { mergeConfig } from 'vite';

const here = (file: string) => fileURLToPath(new URL(file, import.meta.url));

export default defineMain({
  framework: '@storybook/react-vite',
  stories: ['../../host/src/**/*.stories.tsx', '../../host/src/**/*.mdx'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y'],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  viteFinal: (config) =>
    mergeConfig(config, {
      resolve: {
        alias: [
          { find: /^(\.\.\/)+\.turbobook\/preview$/, replacement: here('./preview.tsx') },
          { find: 'turbobook/test', replacement: here('./test.ts') },
          { find: 'turbobook/preview', replacement: here('./page.ts') },
          {
            find: 'turbobook/blocks',
            replacement: fileURLToPath(import.meta.resolve('@storybook/addon-docs/blocks')),
          },
        ],
      },
    }),
});
