// The layout a browser remembers: which parts are hidden, where the panel sits, how large they are.
//
// The root element holds it, as `data-` attributes and CSS variables, and the stylesheet does the
// rest. React never renders it: the server's HTML is the same for everyone, and there is nothing to
// hydrate. Local storage keeps a copy, and `RESTORE` puts that copy back before the first paint.

import { useSyncExternalStore } from 'react';

const KEY = 'turbobook:layout';

/** The script in the head of every page. A name that starts with `--` is a CSS variable, any other an attribute. */
export const RESTORE = `try{var s=JSON.parse(localStorage.getItem('${KEY}'))||{},r=document.documentElement;for(var k in s)k[0]=='-'?r.style.setProperty(k,s[k]):r.setAttribute('data-'+k,s[k])}catch(e){}`;

export type Part = 'nav' | 'panel' | 'toolbar';
export type Size = '--nav-width' | '--panel-height' | '--panel-width';

/** Changes the page, and nothing else. `undefined` is the default. */
export function apply(name: string, value: string | undefined) {
  const root = document.documentElement;
  if (name.startsWith('--')) root.style.setProperty(name, value ?? '');
  else if (value === undefined) root.removeAttribute(`data-${name}`);
  else root.setAttribute(`data-${name}`, value);
}

/** Changes the page and remembers it. */
export function set(name: string, value: string | undefined) {
  apply(name, value);
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY) ?? '{}'), [name]: value }),
    );
  } catch {
    // Storage can be full or switched off. The page has changed all the same.
  }
}

const isHidden = (part: Part) => document.documentElement.dataset[part] === 'hidden';

/** Calls back when the root element's attributes change: the layout is there and nowhere else. */
const onLayout = (changed: () => void) => {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributes: true });
  return () => observer.disconnect();
};

/**
 * Whether a part is shown, for a part of the page that says so (the settings menu). The server's
 * HTML is the same for everyone, so there every part is shown: only a part the browser draws
 * after a press may ask.
 */
export const useShown = (part: Part) =>
  useSyncExternalStore(
    onLayout,
    () => !isHidden(part),
    () => true,
  );

export const toggle = (part: Part) => set(part, isHidden(part) ? undefined : 'hidden');

/** Full screen is not a state of its own: it is the sidebar and the panel both hidden. */
export function toggleFullScreen() {
  const value = isHidden('nav') && isHidden('panel') ? undefined : 'hidden';
  set('nav', value);
  set('panel', value);
}

/** From this width up the sidebar and the panel are part of the page: the stylesheet's `wide` breakpoint. */
export const WIDE = '(width >= 600px)';

/** The parts of the shell that are behind each drawer while it is open. */
const BEHIND = {
  nav: '.turbobook-main, .turbobook-bar',
  panel: '.turbobook-toolbar, .turbobook-canvas, .turbobook-bar',
};

/**
 * On a narrow screen the sidebar and the panel are drawers, one open at a time. Which one is on the
 * root element like the rest, and is not remembered. What is behind an open drawer is `inert`: out
 * of reach of the pointer, of the keyboard and of a screen reader. That is an attribute and not a
 * rule of the stylesheet (`interactivity`), because every browser knows the attribute.
 */
function showDrawer(drawer?: keyof typeof BEHIND) {
  apply('drawer', drawer);
  for (const part of document.querySelectorAll<HTMLElement>(Object.values(BEHIND).join()))
    part.inert = drawer !== undefined && part.matches(BEHIND[drawer]);
}
export const openDrawer = (drawer: keyof typeof BEHIND) => showDrawer(drawer);
export const closeDrawer = () => showDrawer();

/** The panel sits under the canvas, or to the right of it. */
export const movePanel = () =>
  set(
    'panel-position',
    document.documentElement.dataset.panelPosition === 'right' ? undefined : 'right',
  );

/**
 * Where the focus goes for each part, from a key (`1`, `2`, `3`): the row of the tree that is its
 * stop for the Tab key, the frame of the canvas (or the page, where there is none), and the tab of
 * the panel that is open. A part that is hidden is shown first; on a narrow screen it is a drawer.
 */
const FOCUS = {
  nav: ['.turbobook-nav [role="treeitem"][tabindex="0"]', '.turbobook-nav input'],
  canvas: ['.turbobook-canvas:not([data-aside]) iframe', '#turbobook-main'],
  panel: ['.turbobook-panel [aria-current="page"]'],
} as const;

export function focusPart(part: keyof typeof FOCUS) {
  // A page without a panel (docs, settings) has nothing to show or to focus for it.
  if (part === 'panel' && !document.querySelector('.turbobook-panel')) return;
  const narrow = !window.matchMedia(WIDE).matches;
  if (part === 'nav' || part === 'panel') {
    if (narrow) openDrawer(part);
    else if (isHidden(part)) set(part, undefined);
  } else if (narrow) closeDrawer();
  FOCUS[part]
    .map((selector) => document.querySelector<HTMLElement>(selector))
    .find(Boolean)
    ?.focus();
}
