import { channel, definePreviewAddon } from 'turbobook/preview';

import './outline.css';

/** Marks the page when the global `outline` is on; the stylesheet draws the lines. */
const mark = (on: unknown) =>
  document.documentElement.toggleAttribute('data-turbobook-outline', Boolean(on));

// The global changes while a story is shown, without a new run: the page's state says so.
channel.onState(({ globals }) => mark(globals.outline));

/**
 * The preview entry: a preview file lists it, `addons: [outline()]`. It renders nothing, so it needs
 * no renderer: a hook marks the page as a story starts, with the globals the story has, and the
 * channel when they change.
 */
export default () =>
  definePreviewAddon({ beforeEach: ({ globals }) => void mark(globals.outline) });
