import { withOutline } from 'sb-addon-outline/preview';
import { definePreview } from 'sb/react';

import '../src/theme.css';

// The real Storybook that `pnpm compare` builds has its own copy of this file, real/.storybook/preview.tsx: keep the two in step.
export default definePreview({
  parameters: {
    layout: 'padded',
  },
  decorators: [
    withOutline,
    // The theme menu is declared in vite.config.ts, where the server reads it. This is its other half: the story reads the global.
    (Story, { globals }) => (
      <div className={`theme theme-${globals.theme}`}>
        <Story />
      </div>
    ),
  ],
  // The same menu as a preview file declares it. The toolbar does not read this: the server learns it
  // only from a story's run (`context.project()`). It is here for the checks of that second source,
  // which the contracts carry until it is decided where a menu is declared.
  globalTypes: {
    theme: {
      description: 'The theme of the components',
      toolbar: { title: 'Theme', icon: 'paintbrush', items: [{ value: 'light', title: 'Light' }, { value: 'dark', title: 'Dark' }], dynamicTitle: true },
    },
  },
  initialGlobals: { theme: 'light' },
});
