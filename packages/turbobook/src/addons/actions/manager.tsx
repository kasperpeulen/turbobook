import { defineManagerAddon } from 'turbobook/manager';

import ActionsPanel, { ActionsBadge, loader } from './panel.tsx';

export default defineManagerAddon({
  // Its tab says how many calls this tab heard: nothing the server knows, so its badge asks for nothing.
  panels: [
    {
      name: 'actions',
      title: 'Actions',
      component: ActionsPanel,
      loader,
      badge: { component: ActionsBadge },
    },
  ],
});
