import { defineManagerAddon } from 'turbobook/manager';

import FilePanel, { loader } from './panel.tsx';

export default defineManagerAddon({
  panels: [{ name: 'file', title: 'File', component: FilePanel, loader }],
});
