import { useLayoutEffect } from 'react';
import { definePreview } from 'turbobook/react';

import a11y from '../../addon-a11y/src/preview.ts';
import outline from '../../addon-outline/src/preview.ts';
import * as manager from './in-manager.tsx';

import './preview.css';

/**
 * A story page is on the origin of the manager that shows it, so the two share one local storage,
 * and here both are a manager: a story that resizes a sidebar would resize the real one. For as
 * long as a story is shown the page has a storage of its own, in memory, that starts empty.
 */
function ownStorage() {
  const items = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return items.size;
    },
    key: (index) => [...items.keys()][index] ?? null,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, String(value)),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
  };
  Object.defineProperty(window, 'localStorage', { configurable: true, value: storage });
  // The page's own again: the property the window had before this one.
  return () => void Reflect.deleteProperty(window, 'localStorage');
}

/** The layout a manager remembers is on the root element (`src/manager/layout.ts`). The next story starts without it. */
function ownLayout() {
  const root = document.documentElement;
  return () => {
    for (const name of ['nav', 'panel', 'toolbar', 'panelPosition', 'drawer']) delete root.dataset[name];
    for (const size of ['--nav-width', '--panel-height', '--panel-width']) root.style.removeProperty(size);
  };
}

/**
 * A menu fades in and a tooltip slides. What looks at the story once its test is over (the
 * accessibility check, which runs after this hook) sees where those end, not a colour halfway.
 * It is over when nothing has moved for a moment: a popup that closes starts to fade a render
 * later. An animation that never ends is not waited for.
 */
async function settled() {
  const ending = () => document.getAnimations().filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime));
  for (let quiet = false; !quiet; ) {
    await Promise.allSettled(ending().map((animation) => animation.finished));
    await new Promise((resolve) => setTimeout(resolve, 50));
    quiet = ending().length === 0;
  }
}

/**
 * The manager asks for its fonts with `font-display: optional`: a page whose font comes late keeps
 * the fallback, so nothing moves after the first paint. A story then looks one way or the other,
 * by what a cache held. Here the fonts are there before the story is, so it always looks the same.
 */
const fonts = () => Promise.all(['400', '700'].map((weight) => document.fonts.load(`${weight} 1em "Nunito Sans"`)));

export default definePreview({
  // The story page's halves of the addons that have one. Their other halves are listed in vite.config.ts.
  addons: [outline, a11y],
  parameters: { layout: 'padded' },
  // Every story runs in a manager of its own (in-manager.tsx): its router, its answers, its reports.
  loaders: [manager.loader, fonts],
  beforeEach: [ownStorage, ownLayout, manager.beforeEach],
  afterEach: settled,
  decorators: [
    manager.decorator,
    // The theme menu is declared in vite.config.ts. This is its other half: the page says which
    // theme it is, on its root element, so a menu or a tooltip that is drawn outside the story has it too.
    (Story, { globals }) => {
      useLayoutEffect(() => {
        document.documentElement.dataset.theme = globals.theme;
      }, [globals.theme]);
      return <Story />;
    },
  ],
});
