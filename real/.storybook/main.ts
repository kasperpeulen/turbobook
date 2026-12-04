// The real Storybook, built from the host's own story files, so that both sides of the comparison
// show the same stories. A story file imports two things that name the prototype: its preview file
// and the prototype's test module. Here both resolve to this Storybook's own.
import { fileURLToPath } from 'node:url';

import { defineMain } from '@storybook/react-vite/node';
import { mergeConfig } from 'vite';

const here = (file: string) => fileURLToPath(new URL(file, import.meta.url));

export default defineMain({
  framework: '@storybook/react-vite',
  stories: ['../../host/src/**/*.stories.tsx', '../*.mdx'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y'],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  viteFinal: (config) =>
    mergeConfig(config, {
      resolve: {
        alias: [
          { find: /^(\.\.\/)+\.storybook\/preview$/, replacement: here('./preview.ts') },
          { find: 'sb/test', replacement: here('./test.ts') },
        ],
      },
    }),
});
