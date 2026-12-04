import type { Addon } from 'turbobook/vite';

/**
 * Outline: a line around every element of the story. Its manager entry is one tool, a switch the
 * toolbar draws. Its preview entry, `@turbobook/addon-outline/preview`, reads the global the tool
 * sets: a preview file imports it. No endpoint.
 */
export default function outline(): Addon {
  return {
    name: 'outline',
    manager: new URL('./src/manager.tsx', import.meta.url),
  };
}
