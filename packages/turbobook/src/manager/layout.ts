// The layout a browser remembers: which parts are hidden, where the panel sits, how large they are.
//
// The root element holds it, as `data-` attributes and CSS variables, and the stylesheet does the
// rest. React never renders it: the server's HTML is the same for everyone, and there is nothing to
// hydrate. Local storage keeps a copy, and `RESTORE` puts that copy back before the first paint.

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

export const toggle = (part: Part) => set(part, isHidden(part) ? undefined : 'hidden');

/** Full screen is not a state of its own: it is the sidebar and the panel both hidden. */
export function toggleFullScreen() {
  const value = isHidden('nav') && isHidden('panel') ? undefined : 'hidden';
  set('nav', value);
  set('panel', value);
}

/**
 * On a narrow screen the sidebar and the panel are drawers, one open at a time. Which one is on the
 * root element like the rest, and is not remembered.
 */
export const openDrawer = (drawer: 'nav' | 'panel') => apply('drawer', drawer);
export const closeDrawer = () => apply('drawer', undefined);

/** The panel sits under the canvas, or to the right of it. */
export const movePanel = () =>
  set(
    'panel-position',
    document.documentElement.dataset.panelPosition === 'right' ? undefined : 'right',
  );
