// The twin of .turbobook/preview.tsx, for the real Storybook: keep the two in step. A cut of the monorepo's own preview file (code/.storybook/preview.tsx): its parameters and its
// tags, and one theme around a story. Left out is what belongs to the other stories of the
// monorepo: the docs blocks, the module mocks of the template stories, and the themes side by side.
import addonA11y from '@storybook/addon-a11y';
import addonDocs from '@storybook/addon-docs';
import { definePreview } from '@storybook/react-vite';
import { Global, ThemeProvider, convert, createReset, themes } from 'storybook/theming/emotion';

export default definePreview({
  addons: [addonDocs(), addonA11y()],
  decorators: [
    (Story) => (
      <ThemeProvider theme={convert(themes.light)}>
        <Global styles={createReset} />
        <Story />
      </ThemeProvider>
    ),
  ],
  tags: ['test', 'vitest'],
  parameters: {
    htmlLang: 'en-CA',
    docs: { lang: 'en-US', theme: themes.light, toc: {} },
    themes: { disable: true },
    backgrounds: {
      options: {
        light: { name: 'light', value: '#F6F9FC' },
        dark: { name: 'dark', value: '#1B1C1D' },
        blue: { name: 'blue', value: '#1b1a2c' },
      },
    },
  },
});
