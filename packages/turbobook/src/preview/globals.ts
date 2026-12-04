// The two globals of the core's tools that the story page itself shows. The globals a story
// starts with are its preview file's `initialGlobals`, under those of the page's URL (`csf.ts`).
import type { Globals } from '../shared/contracts.ts';

const line = (alpha: number, direction = '') =>
  `linear-gradient(${direction}rgb(130 130 130 / ${alpha}) 1px, transparent 1px)`;
const GRID = {
  'background-image': [line(0.5), line(0.5, '90deg, '), line(0.25), line(0.25, '90deg, ')].join(),
  'background-size': '100px 100px, 100px 100px, 20px 20px, 20px 20px',
};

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
