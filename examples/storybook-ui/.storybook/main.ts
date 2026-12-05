// Storybook's own UI, as the monorepo's Storybook shows it: the stories of its components and of
// its manager, under the monorepo's titles. The sources are those of the tag v11.1.0-alpha.0, the
// version of `storybook` that is installed, so what they import from the package is what they were
// written against.
import { fileURLToPath } from 'node:url';

import { defineMain } from '@storybook/react-vite/node';
import { mergeConfig } from 'vite';

export default defineMain({
  framework: '@storybook/react-vite',
  stories: [
    { directory: '../core/src/manager', titlePrefix: 'manager' },
    { directory: '../core/src/components/brand', titlePrefix: 'brand' },
    { directory: '../core/src/components/components', titlePrefix: 'components' },
  ],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y'],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  // A story file imports Turbobook's preview file. Here that is this Storybook's own, as in real/.
  viteFinal: (config) =>
    mergeConfig(config, {
      resolve: {
        alias: [
          {
            find: /^(\.\.\/)+\.turbobook\/preview\.tsx$/,
            replacement: fileURLToPath(new URL('./preview.tsx', import.meta.url)),
          },
        ],
      },
    }),
});
