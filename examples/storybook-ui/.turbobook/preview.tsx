// The twin of .storybook/preview.tsx: the same annotations, given to Turbobook's `definePreview`.
// The story files import this file; the real Storybook resolves that import to its own
// (.storybook/main.ts). Keep the two in step.
import './storybook-runtime.ts';
import { definePreview } from '@turbobook/react';
import { Global, ThemeProvider, convert, createReset, themes } from 'storybook/theming/emotion';

export default definePreview({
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
