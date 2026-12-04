// The globals of a story page: those a story starts with, which the plugin has from its options,
// and the two built-in ones that the page itself shows.
import { initialGlobals } from 'virtual:turbobook/globals';

import type { Globals } from '../shared/contracts.ts';

/**
 * The globals of the page's URL, on top of those a story starts with. As with args, the URL holds
 * only what differs. These are the ones the toolbar shows as the project's own, so they also go
 * over the `initialGlobals` of a preview file (`story.globals` puts those under what it is given).
 */
export const withInitialGlobals = (fromUrl: Globals): Globals => ({ ...initialGlobals, ...fromUrl });

const line = (alpha: number, direction = '') => `linear-gradient(${direction}rgb(130 130 130 / ${alpha}) 1px, transparent 1px)`;
const GRID = { 'background-image': [line(0.5), line(0.5, '90deg, '), line(0.25), line(0.25, '90deg, ')].join(), 'background-size': '100px 100px, 100px 100px, 20px 20px, 20px 20px' };

/**
 * `background` (a CSS colour) and `grid`, painted on the page itself. So a frame in the canvas, a
 * frame on a docs page, the story opened alone and a screenshot of it all show the same.
 * They go over what the app's own stylesheet gives the body, as a tool is expected to.
 */
export function paint({ background, grid }: Globals) {
  const { style } = document.body;
  const set = (name: string, value: unknown) => {
    style.removeProperty(name);
    if (typeof value === 'string') style.setProperty(name, value, 'important');
  };
  set('background-color', background);
  for (const [name, value] of Object.entries(GRID)) set(name, grid ? value : undefined);
  // Nothing painted leaves no trace: a page that showed another story first is the same page as a fresh one.
  if (!style.length) document.body.removeAttribute('style');
}
