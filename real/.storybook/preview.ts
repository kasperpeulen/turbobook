// The twin of host/.storybook/preview.ts: the same annotations, given to Storybook's own
// `definePreview`. Keep the two in step. Addons are listed here, where the prototype lists them
// in vite.config.ts.
import addonA11y from '@storybook/addon-a11y';
import addonDocs from '@storybook/addon-docs';
import { definePreview } from '@storybook/react-vite';

export default definePreview({
  addons: [addonDocs(), addonA11y()],
  parameters: {
    layout: 'padded',
  },
  globalTypes: {
    theme: {
      description: 'The theme a story is shown in',
      toolbar: { title: 'Theme', icon: 'paintbrush', items: [{ value: 'light', title: 'Light' }, { value: 'dark', title: 'Dark' }], dynamicTitle: true },
    },
  },
  initialGlobals: { theme: 'light' },
});
