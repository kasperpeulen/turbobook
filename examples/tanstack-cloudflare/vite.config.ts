import { storyPages } from '@turbobook/tanstack-cloudflare/vite';
import react from '@vitejs/plugin-react';
import { turbobook } from 'turbobook/vite';
import { defineConfig } from 'vite';
import { tanstackCloudflare } from 'vitest-plugin-tanstack-cloudflare';

// The stories of this app, with the Worker in the tab. An app that is deployed has them in a config
// of their own, `turbobook.config.ts`: its `vite.config.ts` has `cloudflare()` and `tanstackStart()`,
// which run the Worker in workerd, and `tanstackCloudflare()` takes the place of both.
export default defineConfig({
  plugins: [
    storyPages(tanstackCloudflare({ d1: { DB: { migrations: 'migrations' } } })),
    react(),
    turbobook({ stories: ['stories/*.stories.ts'] }),
  ],
});
