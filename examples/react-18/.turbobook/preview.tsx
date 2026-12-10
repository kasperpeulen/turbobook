import a11y from '@turbobook/addon-a11y/preview';
import measure from '@turbobook/addon-measure/preview';
import outline from '@turbobook/addon-outline/preview';
import { definePreview } from '@turbobook/react';

import file from '../../../host/addons/file/src/preview.ts';

import '../../../host/src/theme.css';

// The preview file of this app: the author's JSX of a docs page is a story of it. The host's stories
// are made with the host's own preview file, which says the same; this one is what Turbobook reads
// for the project (its renderer, its tools).
export default definePreview({
  addons: [measure(), outline(), a11y(), file()],
  parameters: { layout: 'padded' },
  decorators: [
    (Story, { globals }) => (
      <div className={`theme theme-${globals.theme}`}>
        <Story />
      </div>
    ),
  ],
  globalTypes: {
    theme: {
      description: 'The theme of the components',
      toolbar: {
        title: 'Theme',
        icon: 'paintbrush',
        items: [
          { value: 'light', title: 'Light', icon: 'sun' },
          { value: 'dark', title: 'Dark', icon: 'moon' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'light' },
});
