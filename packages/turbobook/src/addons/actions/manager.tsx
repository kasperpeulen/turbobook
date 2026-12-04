import { defineManagerAddon } from 'turbobook/manager';

import ActionsPanel, { loader } from './panel.tsx';

export default defineManagerAddon({
  panels: [{ name: 'actions', title: 'Actions', component: ActionsPanel, loader }],
});
