import a11y from '@turbobook/addon-a11y';
import measure from '@turbobook/addon-measure';
import outline from '@turbobook/addon-outline';
import vue from '@vitejs/plugin-vue';
import { turbobook } from 'turbobook/vite';
import { defineConfig } from 'vite';

// The host's own addon, from its folder: not a package. Its imports are found from the host.
import file from '../../host/addons/file/addon.ts';

// A Vue app. Nothing here says so to Turbobook: .turbobook/preview.ts imports `definePreview` from
// `@turbobook/vue`, and that import is how Turbobook knows.
export default defineConfig({
  // In this workspace `@turbobook/vue` is a link, and would find the Vue of its own folder: this makes it the app's.
  resolve: { dedupe: ['vue'] },
  plugins: [
    vue(),
    turbobook({
      stories: ['src/**/*.{stories,docs}.ts', 'src/**/*.mdx'],
      // Each addon is an imported function, and each is listed once more in .turbobook/preview.ts.
      addons: [measure(), outline(), a11y(), file()],
    }),
  ],
});
