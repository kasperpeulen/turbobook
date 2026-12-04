import type { AddonDefinition } from 'sb/manager';

/**
 * Outline: a line around every element of the story. The whole manager half is this declaration:
 * a tool without items is a switch, and the toolbar draws it. The story page's half is
 * `src/preview.ts`, which the project's preview file imports.
 */
export default {
  tools: [{ global: 'outline', title: 'Outline', icon: 'outline' }],
} satisfies AddonDefinition;
