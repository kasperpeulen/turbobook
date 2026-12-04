// The real Storybook, built from the host's own story files, so that both sides of the comparison
// show the same stories. The two imports that name the prototype are pointed at Storybook's own.
import { fileURLToPath } from 'node:url';

import { defineMain } from '@storybook/react-vite/node';
import { mergeConfig } from 'vite';

export default defineMain({
  framework: '@storybook/react-vite',
  stories: ['../../host/src/**/*.stories.tsx', '../*.mdx'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y'],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  viteFinal: (config) =>
    mergeConfig(config, {
      resolve: {
        alias: [
          // `import preview from '../../.storybook/preview'` in a story file: this Storybook's preview.
          { find: /^(\.\.\/)+\.storybook\/preview$/, replacement: fileURLToPath(new URL('./preview.ts', import.meta.url)) },
          // `import { fn } from 'sb/test'`. A path, because the story files are outside this package.
          { find: 'sb/test', replacement: fileURLToPath(import.meta.resolve('storybook/test')) },
        ],
      },
    }),
});
