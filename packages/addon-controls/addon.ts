import type { Addon } from 'turbobook/contracts';

/** The Controls panel: one endpoint on the server, and a panel under the story that reads it. */
export default {
  server: './src/api.ts',
  panels: [{ path: 'controls', title: 'Controls', route: './src/panel.tsx' }],
} satisfies Addon;
