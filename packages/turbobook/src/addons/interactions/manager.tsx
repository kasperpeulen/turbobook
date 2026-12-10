import { reports } from 'turbobook/contracts';
import { defineManagerAddon, factBadge } from 'turbobook/manager';

import InteractionsPanel, { loader } from './panel.tsx';

export default defineManagerAddon({
  // Its tab shows how the story's test went: the core's fact `core/test`.
  panels: [
    {
      name: 'interactions',
      title: 'Interactions',
      component: InteractionsPanel,
      loader,
      badge: factBadge(reports.test),
    },
  ],
});
