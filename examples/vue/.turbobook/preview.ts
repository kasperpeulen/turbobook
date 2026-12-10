import a11y from '@turbobook/addon-a11y/preview';
import measure from '@turbobook/addon-measure/preview';
import outline from '@turbobook/addon-outline/preview';
import { definePreview } from '@turbobook/vue';
import { h } from 'vue';

import file from '../../../host/addons/file/src/preview.ts';

import '../src/theme.css';

// The twin of host/.turbobook/preview.tsx, for Vue: the import above is how Turbobook knows this
// project is on Vue. A decorator is a render function, and `Story` a component.
export default definePreview({
  // The preview entries of the addons, each as its function gives it. The addons themselves are listed in vite.config.ts.
  addons: [measure(), outline(), a11y(), file()],
  parameters: {
    layout: 'padded',
  },
  // Before every story: nothing an earlier story saved is there. And once more when the story
  // goes, so it leaves nothing behind either. Only the app's own keys.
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
    (Story, { globals }) => h('div', { class: `theme theme-${globals.theme}` }, h(Story)),
  ],
  // The project's own tools, as CSF has them, written as literals: the server reads them from this file's text.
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
