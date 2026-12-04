// The manager's own Storybook: this package is a project of the prototype, like any component
// library. `pnpm storybook` serves it, `pnpm build-turbobook` builds it. Nothing here is part of
// the product: the manager a user gets is linked by `plugin/link.ts`, with a config of its own.
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { turbobook } from 'turbobook/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // The addons are packages next to this one, and have no React of their own: in the product the
  // link gives them the manager's (`plugin/link.ts`). On a story page they get this project's.
  resolve: { dedupe: ['react', 'react-dom'] },
  plugins: [
    react(),
    // The manager's stylesheet is Tailwind: on a story page the project compiles it, as the link does for the product.
    tailwindcss(),
    turbobook({
      stories: ['src/manager/**/*.stories.tsx', '../addon-*/src/**/*.stories.tsx'],
      // By path and not by package name: the addons depend on this package, not the other way around.
      addons: ['controls', 'actions', 'interactions', 'docs', 'outline', 'a11y'].map((name) => `../addon-${name}/addon.ts`),
      // The manager has a light and a dark look. A decorator in .turbobook/preview.tsx reads the global.
      tools: [
        {
          global: 'theme',
          title: 'Theme',
          icon: 'paintbrush',
          dynamicTitle: true,
          items: [
            { value: 'light', title: 'Light', icon: 'sun' },
            { value: 'dark', title: 'Dark', icon: 'moon' },
          ],
        },
      ],
      initialGlobals: { theme: 'light' },
    }),
  ],
});
