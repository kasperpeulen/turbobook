import { defineManagerAddon } from 'turbobook/manager';

import ControlsPanel, { ControlsBadge, loader } from './panel.tsx';

export default defineManagerAddon({
  // Its tab says how many controls the story has, whichever panel is open: the badge asks for the rows too.
  panels: [
    {
      name: 'controls',
      title: 'Controls',
      component: ControlsPanel,
      loader,
      badge: { component: ControlsBadge, loader },
    },
  ],
});
