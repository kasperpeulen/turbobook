import a11y from 'turbobook-addon-a11y/preview';
import outline from 'turbobook-addon-outline/preview';
import { definePreview } from '@turbobook/react';

import '../src/theme.css';

// The real Storybook that `pnpm compare` builds has its own copy of this file, real/.storybook/preview.tsx: keep the two in step.
export default definePreview({
  // The story page's halves of the addons that have one. Their other halves are listed in vite.config.ts.
  addons: [outline, a11y],
  parameters: {
    layout: 'padded',
  },
  // Before every story: nothing an earlier story saved is there. And once more when the story
  // goes, so it leaves nothing behind either. Only the app's own keys: a story page shares its
  // storage with whatever else is on this origin.
  beforeEach() {
    const forget = () => {
      for (const key of Object.keys(localStorage)) if (key.startsWith('app:')) localStorage.removeItem(key);
    };
    forget();
    return forget;
  },
  decorators: [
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
