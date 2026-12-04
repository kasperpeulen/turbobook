import type { Decorator, PreviewAddon } from 'turbobook/react';

import './outline.css';

/**
 * It reads the global the tool sets and marks the page; the stylesheet draws the lines.
 * The story is called, not rendered as an element, so this file imports no React: the addon works
 * with whichever React the project has.
 */
const withOutline: Decorator = (Story, { globals }) => {
  document.documentElement.toggleAttribute('data-turbobook-outline', Boolean(globals.outline));
  return (Story as () => ReturnType<Decorator>)();
};

/** The story page's half of the addon: the project's preview file lists it in its `addons`. */
export default { decorators: [withOutline] } satisfies PreviewAddon;
