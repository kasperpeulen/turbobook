import { defineManagerAddon, factBadge } from 'turbobook/manager';

import AccessibilityPanel, { loader } from './panel.tsx';
import { a11yResult } from './report.ts';

export default defineManagerAddon({
  // Its tab shows how many rules failed.
  panels: [
    {
      name: 'accessibility',
      title: 'Accessibility',
      component: AccessibilityPanel,
      loader,
      badge: factBadge(a11yResult),
    },
  ],
});
