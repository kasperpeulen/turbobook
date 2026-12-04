// The twin of host/.turbobook/preview.tsx: the same annotations, given to Storybook's own
// `definePreview`. Keep the two in step. Addons are listed here, where the prototype lists them
// in vite.config.ts, and so is the theme menu. Outline is built into this Storybook.
import addonA11y from '@storybook/addon-a11y';
import addonDocs from '@storybook/addon-docs';
import { definePreview } from '@storybook/react-vite';
import { expect, spyOn, waitFor } from 'storybook/test';

import '../../host/src/theme.css';

export default definePreview({
  addons: [addonDocs(), addonA11y()],
  parameters: {
    layout: 'padded',
    // Turbobook has a table of contents on every docs page with headings; here it is asked for.
    docs: { toc: true },
  },
  // As in the host's preview file: a story starts and ends without what a story saved. And one
  // thing more: the prototype hands a play function `expect`, `waitFor` and `spyOn` in its
  // context, so they are put there.
  beforeEach(context) {
    Object.assign(context, { expect, waitFor, spyOn });
    const forget = () => {
      for (const key of Object.keys(localStorage))
        if (key.startsWith('app:')) localStorage.removeItem(key);
    };
    forget();
    return forget;
  },
  globalTypes: {
    theme: {
      toolbar: {
        title: 'Theme',
        icon: 'paintbrush',
        dynamicTitle: true,
        items: [
          { value: 'light', title: 'Light', icon: 'sun' },
          { value: 'dark', title: 'Dark', icon: 'moon' },
        ],
      },
    },
  },
  initialGlobals: { theme: 'light' },
  decorators: [
    (Story, { globals }) => (
      <div className={`theme theme-${globals.theme}`}>
        <Story />
      </div>
    ),
  ],
});
