// The story page's half of the addon. After a story has run, play function and all, it checks what
// is on the page with axe and reports what that found. The project's preview file lists it:
//
//   import a11y from 'sb-addon-a11y/preview';
//   export default definePreview({ addons: [a11y] });
//
// It is an `afterEach` that takes no tool of a play function, so it is not part of the story's
// test and loads none of what a test needs. A story or the project sets `parameters.a11y`.
import type { AxeResults, Result } from 'axe-core';
// axe is 650 KB of script. It is a file of its own, which a page asks for after its first story is shown.
import axeUrl from 'axe-core/axe.min.js?url';
import { channel, type PreviewAddon, type StoryContext } from 'sb/preview';

import { a11yResult, HIGHLIGHT, type A11yHighlight, type A11yList, type A11yParameters, type A11yResult, type A11yRule } from './report.ts';

type Axe = typeof import('axe-core');

let loading: Promise<Axe> | undefined;
const load = () =>
  (loading ??= new Promise<Axe>((resolve, reject) => {
    const onload = () => resolve((window as unknown as { axe: Axe }).axe);
    const onerror = () => {
      loading = undefined;
      reject(new Error(`axe could not be loaded from ${axeUrl}.`));
    };
    document.head.append(Object.assign(document.createElement('script'), { src: axeUrl, onload, onerror }));
  }));

/** Resolves once the browser has painted what is on the page. At once when it paints nothing: a tab that is not looked at. */
const painted = () => new Promise<void>((resolve) => (document.hidden ? resolve() : requestAnimationFrame(() => setTimeout(resolve))));

/** axe does one check at a time, and a check cannot be stopped: the next one starts when the last is over. */
let checking: Promise<A11yResult | undefined> = Promise.resolve(undefined);

async function check({ context, config, options }: A11yParameters): Promise<AxeResults> {
  const axe = await load();
  axe.reset();
  // A story is a piece of a page. Whether everything is inside a landmark is asked of a page.
  axe.configure({ ...config, rules: [{ id: 'region', enabled: false }, ...(config?.rules ?? [])] });
  // What is inside the body: a rule about a whole page (its title, its one `main`) is not asked of
  // a story. And where the page says why a story failed is not the story.
  return axe.run(context ?? { include: document.body, exclude: '#storybook-error' }, options ?? {});
}

const HTML = 300;
const rulesOf = (results: Result[], wrong: boolean): A11yRule[] =>
  results.map(({ id, help, description, helpUrl, impact, tags, nodes }) => ({
    id,
    help,
    description,
    helpUrl,
    ...(impact && { impact }),
    tags,
    nodes: nodes.map((node) => ({
      // An element in a shadow tree or a frame has a selector per tree. Only the first kind can be highlighted.
      target: node.target.flat().join(' '),
      html: node.html.length > HTML ? `${node.html.slice(0, HTML)}…` : node.html,
      ...(wrong && node.failureSummary && { summary: node.failureSummary }),
    })),
  }));

const resultOf = ({ violations, incomplete, passes }: AxeResults, test: A11yParameters['test']): A11yResult => ({
  status: violations.length === 0 ? 'success' : test === 'error' ? 'error' : 'warning',
  count: violations.length,
  violations: rulesOf(violations, true),
  incomplete: rulesOf(incomplete, true),
  passes: rulesOf(passes, false),
});
/** The check itself did not work: axe did not load, or it was given something it cannot read. */
const failed = (error: unknown): A11yResult => ({ status: 'error', count: 0, violations: [], incomplete: [], passes: [], error: { message: String((error as Error)?.message ?? error) } });

/** What the last check found, and in which story: a highlight is drawn from it. */
let found: { storyId: string; result: A11yResult } | undefined;

async function afterEach({ storyId, parameters, abortSignal }: StoryContext) {
  const a11y: A11yParameters = parameters.a11y ?? {};
  if (a11y.test === 'off') return;
  // The check keeps the page busy for a moment. Not before the story can be seen.
  await painted();
  const checked = (checking = checking.then(() => (abortSignal.aborted ? undefined : check(a11y).then((results) => resultOf(results, a11y.test), failed))));
  // A story that is replaced does not wait for its check, and what that finds is nobody's.
  const result = await Promise.race([checked, new Promise<void>((resolve) => abortSignal.addEventListener('abort', () => resolve(), { once: true }))]);
  if (!result || abortSignal.aborted) return;
  found = { storyId, result };
  channel.report(a11yResult, result);
  highlight();
}

const COLOURS: Record<A11yList, string> = { violations: '#d43900', incomplete: '#955b1e', passes: '#2a7d2e' };
// A style sheet of the page's own: the elements are found by their selectors, so nothing of the story is touched.
const sheet = new CSSStyleSheet();
document.adoptedStyleSheets.push(sheet);

function highlight() {
  const { storyId, globals } = channel.state();
  const { list, rule } = (globals[HIGHLIGHT] ?? {}) as Partial<A11yHighlight>;
  const nodes = (list && found?.storyId === storyId && found.result[list]?.find(({ id }) => id === rule)?.nodes) || [];
  // A rule per element: a selector the page cannot read then leaves the others their line.
  sheet.replaceSync(nodes.map(({ target }) => `${target} { outline: 2px solid ${COLOURS[list!]} !important; outline-offset: 2px !important; box-shadow: 0 0 0 5px rgb(255 255 255 / 0.7) !important; }`).join('\n'));
}
channel.onState(highlight);

export default { afterEach } satisfies PreviewAddon;
