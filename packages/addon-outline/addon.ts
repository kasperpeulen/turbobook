import type { Addon } from 'turbobook/vite';

/**
 * Outline: a line around every element of the story. Its manager entry is one tool, a switch the
 * toolbar draws; its preview entry reads the global the tool sets. No endpoint.
 */
export default function outline(): Addon {
  return {
    name: 'outline',
    manager: new URL('./src/manager.tsx', import.meta.url),
    preview: new URL('./src/preview.ts', import.meta.url),
  };
}
