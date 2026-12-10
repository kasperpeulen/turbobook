// Storybook's keyboard shortcuts. The list is plain data, so a page can show it. The action behind
// an entry comes from the component that owns the state it changes, through `useShortcuts`.
import { useEffect } from 'react';

/**
 * `keys` are modifiers (`alt`, `shift`, and `mod` for ⌘ or Ctrl) and then one key. A capital letter
 * is matched by its place on the keyboard, because Option with a letter types another character on
 * a Mac. Anything else is a `KeyboardEvent.key`, or a `code` such as `Comma`.
 */
type Definition = { label: string; keys: readonly string[] };

export const shortcuts = {
  fullScreen: { label: 'Go full screen', keys: ['alt', 'F'] },
  toggleNav: { label: 'Toggle sidebar', keys: ['alt', 'S'] },
  togglePanel: { label: 'Toggle addons', keys: ['alt', 'A'] },
  panelPosition: { label: 'Toggle addons orientation', keys: ['alt', 'D'] },
  toolbar: { label: 'Toggle toolbar', keys: ['alt', 'T'] },
  search: { label: 'Focus search', keys: ['mod', 'K'] },
  focusNav: { label: 'Focus sidebar', keys: ['1'] },
  focusCanvas: { label: 'Focus canvas', keys: ['2'] },
  focusPanel: { label: 'Focus addons', keys: ['3'] },
  prevComponent: { label: 'Previous component or page', keys: ['alt', 'ArrowUp'] },
  nextComponent: { label: 'Next component or page', keys: ['alt', 'ArrowDown'] },
  prevStory: { label: 'Previous story', keys: ['alt', 'ArrowLeft'] },
  nextStory: { label: 'Next story', keys: ['alt', 'ArrowRight'] },
  shortcutsPage: { label: 'Go to shortcuts page', keys: ['mod', 'shift', 'Comma'] },
  aboutPage: { label: 'Go to about page', keys: ['mod', 'Comma'] },
  collapseAll: { label: 'Collapse all', keys: ['mod', 'shift', 'ArrowUp'] },
  expandAll: { label: 'Expand all', keys: ['mod', 'shift', 'ArrowDown'] },
  storyMenu: { label: 'Open the menu of a story', keys: ['mod', 'shift', 'U'] },
  zoomIn: { label: 'Zoom in', keys: ['alt', 'Equal'] },
  zoomOut: { label: 'Zoom out', keys: ['alt', 'Minus'] },
  zoomReset: { label: 'Zoom to 100%', keys: ['alt', 'Digit0'] },
  remount: { label: 'Reload story', keys: ['alt', 'R'] },
  copyStoryLink: { label: 'Copy story link to clipboard', keys: ['alt', 'shift', 'L'] },
  openInIsolation: { label: 'Open in isolation mode', keys: ['alt', 'shift', 'I'] },
  openInEditor: { label: 'Open in editor', keys: ['alt', 'shift', 'E'] },
} as const satisfies Record<string, Definition>;

export type ShortcutId = keyof typeof shortcuts;

const CAPS: Record<string, string> = {
  mod: '⌘',
  alt: '⌥',
  shift: '⇧',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Comma: ',',
  Equal: '=',
  Minus: '-',
  Digit0: '0',
};
/** The keys of a shortcut as they are printed on the key caps. */
export const keyCaps = (id: ShortcutId) =>
  shortcuts[id].keys.map((key) => CAPS[key] ?? key).join(' ');
type Actions = Partial<Record<ShortcutId, () => void>>;

const actions: Actions = {};

/** Supplies the actions of some shortcuts for as long as the component is on the page. */
export function useShortcuts(supplied: Actions) {
  useEffect(() => {
    Object.assign(actions, supplied);
    return () => {
      for (const id of Object.keys(supplied) as ShortcutId[])
        if (actions[id] === supplied[id]) delete actions[id];
    };
  });
}

export const run = (id: ShortcutId) => actions[id]?.();

/** The shortcut a key press stands for, if any. */
export function match(event: KeyboardEvent): ShortcutId | undefined {
  // Someone who is typing means the character. A checkbox or a radio button takes no characters.
  const { target } = event;
  const typing =
    target instanceof HTMLInputElement
      ? !['checkbox', 'radio'].includes(target.type)
      : target instanceof HTMLElement &&
        (target.isContentEditable || ['TEXTAREA', 'SELECT'].includes(target.tagName));
  if (typing) return;
  const held: Record<string, boolean> = {
    alt: event.altKey,
    shift: event.shiftKey,
    mod: event.metaKey || event.ctrlKey,
  };
  return (Object.keys(shortcuts) as ShortcutId[]).find((id) => {
    const keys: readonly string[] = shortcuts[id].keys;
    const key = keys.at(-1)!;
    const pressed = /^[A-Z]$/.test(key)
      ? event.code === `Key${key}`
      : event.key === key || event.code === key;
    return (
      pressed && Object.keys(held).every((modifier) => held[modifier] === keys.includes(modifier))
    );
  });
}

/** The one key listener, on `window`. */
export function onKeyDown(event: KeyboardEvent) {
  const id = match(event);
  if (!id || !actions[id]) return;
  event.preventDefault();
  run(id);
}
