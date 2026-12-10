import type { Addon } from 'turbobook/vite';

/**
 * Measure: the size of the element under the pointer, and its margin, border and padding, as
 * Storybook's measure tool shows them. Its manager entry is one tool, a switch the toolbar draws.
 * Its preview entry, `@turbobook/addon-measure/preview`, reads the global the tool sets
 * (`measureEnabled`, Storybook's name): a preview file imports it. No endpoint.
 */
export default function measure(): Addon {
  return {
    name: 'measure',
    manager: new URL('./src/manager.tsx', import.meta.url),
  };
}
