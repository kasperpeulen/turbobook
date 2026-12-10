import { defineManagerAddon } from 'turbobook/manager';

import ControlsPanel, { loader } from './panel.tsx';

export default defineManagerAddon({
  panels: [{ name: 'controls', title: 'Controls', component: ControlsPanel, loader }],
});
