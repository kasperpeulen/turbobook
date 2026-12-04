// What is declared in Node about the whole project: the toolbar's tools and the globals a story
// starts with. They come from the plugin's options and the addons' manifests, so the server knows
// them before any story has run, and without one ever running.
import type { Json, TurbobookOptions, Tool } from '../src/shared/contracts.ts';

/**
 * Nothing here was reported by a run. That is the difference with the contract's `Project`
 * (`turbobook.project()`), whose `tools` are the menus a preview file declares, known once a story
 * has run. The toolbar is drawn from this one.
 */
export type Declared = { tools: Tool[]; initialGlobals: Record<string, Json> };

const percent = (zoom: number) => ({ value: zoom, title: `${zoom * 100}%` });

/**
 * The built-in tools. They are tools like any other: the value of an item is what its reader
 * needs, so no list of names has to be known on the other side. The story page paints `grid` and
 * `background` (`preview/globals.ts`); the canvas gives its frame the `viewport` and the `zoom`.
 */
const CORE_TOOLS: Tool[] = [
  { global: 'zoom', title: 'Zoom', dynamicTitle: true, items: [0.5, 0.75, 1, 1.25, 1.5, 2].map(percent) },
  { global: 'grid', title: 'Grid', icon: 'grid' },
  {
    global: 'background',
    title: 'Background',
    icon: 'photo',
    items: [
      { value: '#f8f8f8', title: 'Light' },
      { value: '#333333', title: 'Dark' },
    ],
  },
  {
    global: 'viewport',
    title: 'Viewport',
    icon: 'grow',
    dynamicTitle: true,
    items: [
      { value: { width: 320, height: 568 }, title: 'Small mobile', icon: 'mobile' },
      { value: { width: 414, height: 896 }, title: 'Large mobile', icon: 'mobile' },
      { value: { width: 834, height: 1112 }, title: 'Tablet', icon: 'tablet' },
      { value: { width: 1280, height: 1024 }, title: 'Desktop', icon: 'browser' },
    ],
  },
];
const CORE_GLOBALS = { zoom: 1 };

/**
 * One list for the toolbar: the built-in tools, those of the addons, then the project's own.
 * There is one tool per global. A later one takes the place of an earlier one, where that one stood.
 */
export function declare(addonTools: Tool[], { tools = [], initialGlobals = {} }: Pick<TurbobookOptions, 'tools' | 'initialGlobals'>): Declared {
  const byGlobal = new Map<string, Tool>();
  for (const tool of [...CORE_TOOLS, ...addonTools, ...tools]) byGlobal.set(tool.global, tool);
  return { tools: [...byGlobal.values()], initialGlobals: { ...CORE_GLOBALS, ...initialGlobals } };
}

/** The module a story page imports its initial globals from. It is in the user's graph, so every story page shares it. */
export const GLOBALS = 'virtual:turbobook/globals';
export const globalsModule = ({ initialGlobals }: Declared) => `export const initialGlobals = ${JSON.stringify(initialGlobals)};\n`;
