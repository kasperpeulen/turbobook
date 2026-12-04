import { definePreview } from 'sb/react';

// The real Storybook that `pnpm compare` builds has its own copy of this file, real/.storybook/preview.ts: keep the two in step.
export default definePreview({
  parameters: {
    layout: 'padded',
  },
  // A toolbar menu. The server learns it from a story's run and has it for every page after that.
  globalTypes: {
    theme: {
      description: 'The theme of the components',
      toolbar: { title: 'Theme', icon: 'paintbrush', items: [{ value: 'light', title: 'Light' }, { value: 'dark', title: 'Dark' }], dynamicTitle: true },
    },
  },
  initialGlobals: { theme: 'light' },
});
