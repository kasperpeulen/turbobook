// The global of the core's tools that the story page itself shows: `backgrounds`. The globals a
// story starts with are its preview file's `initialGlobals`, under those of the page's URL (`csf.ts`).
import type { Globals } from '../shared/contracts.ts';
import type { ToolbarParameters } from '../shared/contracts.ts';
import { resolveBackground } from '../shared/toolbar.ts';

const line = (alpha: number, direction = '') =>
  `linear-gradient(${direction}rgb(130 130 130 / ${alpha}) 1px, transparent 1px)`;
const GRID = {
  'background-image': [line(0.5), line(0.5, '90deg, '), line(0.25), line(0.25, '90deg, ')].join(),
  'background-size': '100px 100px, 100px 100px, 20px 20px, 20px 20px',
};

/** The rule for the page's `body`, in a stylesheet of the document: a whole app brings a `<body>` of its own, and another with every page. */
let painted: CSSStyleDeclaration | undefined;
const body = () => {
  if (painted) return painted;
  const sheet = new CSSStyleSheet();
  sheet.insertRule('body {}');
  document.adoptedStyleSheets.push(sheet);
  return (painted = (sheet.cssRules[0] as CSSStyleRule).style);
};

/**
 * The background the global names among the story's own options (`parameters.backgrounds`), and
 * the grid, painted on the page itself. So a frame in the canvas, a frame on a docs page, the story
 * opened alone and a screenshot of it all show the same. They go over what the app's own stylesheet
 * gives the body, as a tool is expected to. A key the options do not have paints nothing: the
 * toolbar says so.
 */
export function paint(globals: Globals, parameters: ToolbarParameters) {
  const { option, grid } = resolveBackground(parameters.backgrounds, globals.backgrounds);
  const background = parameters.backgrounds?.disable ? undefined : option?.value;
  const style = body();
  const set = (name: string, value: unknown) => {
    style.removeProperty(name);
    if (typeof value === 'string') style.setProperty(name, value, 'important');
  };
  set('background-color', background);
  for (const [name, value] of Object.entries(GRID)) set(name, grid ? value : undefined);
}
