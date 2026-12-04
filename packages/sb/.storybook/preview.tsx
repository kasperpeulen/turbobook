import { useLayoutEffect } from 'react';
import { definePreview } from 'sb/react';

import a11y from '../../addon-a11y/src/preview.ts';
import outline from '../../addon-outline/src/preview.ts';

import * as manager from './in-manager.tsx';

import './preview.css';

export default definePreview({
  // The story page's halves of the addons that have one. Their other halves are listed in vite.config.ts.
  addons: [outline, a11y],
  parameters: { layout: 'padded' },
  // Every story runs in a manager of its own (in-manager.tsx): its router, its answers, its reports.
  loaders: [manager.loader],
  beforeEach: manager.beforeEach,
  decorators: [
    manager.decorator,
    // The theme menu is declared in vite.config.ts. This is its other half: the page says which
    // theme it is, on its root element, so a menu or a tooltip that is drawn outside the story has it too.
    (Story, { globals }) => {
      useLayoutEffect(() => {
        document.documentElement.dataset.theme = globals.theme;
      }, [globals.theme]);
      return <Story />;
    },
  ],
});
