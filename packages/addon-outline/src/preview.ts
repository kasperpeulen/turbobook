import type { Decorator } from 'sb/react';

import './outline.css';

/**
 * The story page's half of the addon: the project's preview file puts this in its `decorators`.
 * It reads the global the tool sets and marks the page; the stylesheet draws the lines.
 * The story is called, not rendered as an element, so this file imports no React: the addon works
 * with whichever React the project has.
 */
export const withOutline: Decorator = (Story, { globals }) => {
  document.documentElement.toggleAttribute('data-sb-outline', Boolean(globals.outline));
  return (Story as () => ReturnType<Decorator>)();
};
