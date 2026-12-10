import a11y from '@turbobook/addon-a11y/preview';
import measure from '@turbobook/addon-measure/preview';
import outline from '@turbobook/addon-outline/preview';
import { definePreview } from '@turbobook/react';

import file from '../addons/file/src/preview.ts';

import '../src/theme.css';

// The real Storybook that `pnpm compare` builds has its own copy of this file, real/.storybook/preview.tsx: keep the two in step.
export default definePreview({
  // The preview entries of the addons, each as its function gives it. The addons themselves are listed in vite.config.ts.
  addons: [measure(), outline(), a11y(), file()],
  parameters: {
    layout: 'padded',
  },
  // Before every story: nothing an earlier story saved is there. And once more when the story
  // goes, so it leaves nothing behind either. Only the app's own keys: a story page shares its
  // storage with whatever else is on this origin.
  beforeEach() {
    const forget = () => {
      for (const key of Object.keys(localStorage))
        if (key.startsWith('app:')) localStorage.removeItem(key);
    };
    forget();
    return forget;
  },
  decorators: [
    // The story reads the global of the theme menu, which is declared below.
    (Story, { globals }) => (
      <div className={`theme theme-${globals.theme}`}>
        <Story />
      </div>
    ),
  ],
  // The project's own tools, as CSF has them. The server reads these two from this file's text,
  // without running it, so the toolbar has the menu in its first HTML: they are written as literals.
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
