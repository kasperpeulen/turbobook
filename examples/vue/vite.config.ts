import a11y from '@turbobook/addon-a11y';
import outline from '@turbobook/addon-outline';
import vue from '@vitejs/plugin-vue';
import { turbobook } from 'turbobook/vite';
import { defineConfig } from 'vite';

// Not a package: a folder outside the workspace, with no dependencies and no build.
import file from '../../outside-addon/addon.ts';

// A Vue app. Nothing here says so to Turbobook: .turbobook/preview.ts imports `definePreview` from
// `@turbobook/vue`, and that import is how Turbobook knows.
export default defineConfig({
  // In this workspace `@turbobook/vue` is a link, and would find the Vue of its own folder: this makes it the app's.
  resolve: { dedupe: ['vue'] },
  plugins: [
    vue(),
    turbobook({
      stories: ['src/**/*.stories.ts', 'src/**/*.mdx'],
      // Each addon is an imported function, and each is listed once more in .turbobook/preview.ts.
      addons: [outline(), a11y(), file()],
      // A story that does not pass its run fails the build. The ones that fail on purpose are tagged `!test`.
      strict: true,
    }),
  ],
});
