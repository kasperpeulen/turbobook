// The colours of code, said once: the palette of react.dev's examples, light and dark. Few kinds on
// purpose, the ones a reader tells apart: a keyword, a tag, a name that is called or drawn, a
// property, a value. Everything else is plain.
//
// Whoever colours code takes its colours from here: the server (Shiki, `plugin/code-theme.ts`) and
// the manager, for the editor of a story's code (`manager/components/code-mirror.ts`).

/** A colour, light and dark. */
type Pair = readonly [light: string, dark: string];

export const CODE_COLOURS = {
  plain: ['#24292e', '#ffffff'],
  comment: ['#6a737d', '#757575'],
  keyword: ['#d73a49', '#77b7d7'],
  /** An element of the platform: `<button>`. */
  tag: ['#22863a', '#dfab5c'],
  /** A name that is called or drawn: a function, a component. */
  definition: ['#6f42c1', '#86d9ca'],
  /** A name inside something: a prop, a key, a member. */
  property: ['#005cc5', '#77b7d7'],
  /** A number, `true`, `null`. */
  static: ['#032f62', '#c64640'],
  string: ['#032f62', '#977cdc'],
} as const satisfies Record<string, Pair>;
export type CodeKind = keyof typeof CODE_COLOURS;

/** What code stands on. */
export const CODE_BACKGROUND: Pair = ['#ffffff', '#16181d'];

/** A pair as CSS: the `color-scheme` where the code stands picks one, as it does for the manager's own colours. */
export const lightDark = ([light, dark]: Pair) => `light-dark(${light}, ${dark})`;
