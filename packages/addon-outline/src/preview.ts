import type { PreviewAddon, StoryContext } from 'turbobook/preview';

import './outline.css';

/**
 * It reads the global the tool sets and marks the page; the stylesheet draws the lines.
 * The story is called, not rendered as an element, so this file needs no renderer: the addon works
 * with React and Vue alike, and with whichever version of them the project has.
 */
const withOutline = <TElement>(Story: () => TElement, { globals }: StoryContext): TElement => {
  document.documentElement.toggleAttribute('data-turbobook-outline', Boolean(globals.outline));
  return Story();
};

/** The story page's half of the addon: the project's preview file lists it in its `addons`. */
export default { decorators: [withOutline] } satisfies PreviewAddon;
