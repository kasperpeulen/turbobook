// The story page's half of the addon. After a story has run, play function and all, it checks what
// is on the page with axe and reports what that found. The project's preview file lists it:
//
//   import a11y from '@turbobook/addon-a11y/preview';
//   export default definePreview({ addons: [a11y()] });
//
// It is an `afterEach` that takes no tool of a play function, so it is not part of the story's
// test and loads none of what a test needs. A story or the project sets `parameters.a11y`.
import type { AxeResults, Result } from 'axe-core';
import type { PageState } from 'turbobook/contracts';
import { channel, definePreviewAddon, type StoryContext } from 'turbobook/preview';

import {
  a11yResult,
  HIGHLIGHT,
  NODES,
  type A11yHighlight,
  type A11yList,
  type A11yParameters,
  type A11yResult,
  type A11yRule,
  type A11yTypes,
} from './report.ts';

/** How long the check waits for the browser to draw the story. A frame nobody sees is drawn late, or never. */
const PAINT_MS = 100;

/**
 * Resolves once the browser has made a frame of what is on the page, so the check does not hold up
 * the story's first paint. It does not wait long: a frame below the fold or in a tab that is not
 * looked at gets no frame for seconds. And not at all for a run that is replaced.
 */
const painted = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve));
    setTimeout(resolve, PAINT_MS);
    signal.addEventListener('abort', () => resolve(), { once: true });
  });

/** axe does one check at a time, and a check cannot be stopped: the next one starts when the last is over. */
let checking: Promise<unknown> = Promise.resolve();

async function check({ context, config, options }: A11yParameters): Promise<AxeResults> {
  // axe is 650 KB of script: a page asks for it when its first story is checked, not before.
  const { default: axe } = await import('axe-core');
  axe.reset();
  // A story is a piece of a page. Whether everything is inside a landmark is asked of a page.
  axe.configure({ ...config, rules: [{ id: 'region', enabled: false }, ...(config?.rules ?? [])] });
  // What is inside the body: a rule about a whole page (its title, its one `main`) is not asked of
  // a story. And where the page says why a story failed is not the story.
  return axe.run(context ?? { include: document.body, exclude: '#turbobook-error' }, options ?? {});
}

const HTML = 300;
/** `wrong`: of a rule that failed or could not be decided an element also says what it is and what is wrong with it. */
const rulesOf = (results: Result[], wrong: boolean): A11yRule[] =>
  results.map(({ id, help, description, helpUrl, impact, tags, nodes }) => ({
    id,
    help,
    description,
    helpUrl,
    ...(impact && { impact }),
    tags,
    total: nodes.length,
    nodes: nodes.slice(0, NODES).map((node) => ({
      target: node.target.flat(),
      ...(wrong && { html: node.html.length > HTML ? `${node.html.slice(0, HTML)}…` : node.html }),
      ...(wrong && node.failureSummary && { summary: node.failureSummary }),
    })),
  }));

const resultOf = (
  { violations, incomplete, passes }: AxeResults,
  test: A11yParameters['test'],
): A11yResult => ({
  status: violations.length === 0 ? 'success' : test === 'error' ? 'error' : 'warning',
  count: violations.length,
  violations: rulesOf(violations, true),
  incomplete: rulesOf(incomplete, true),
  passes: rulesOf(passes, false),
});
/** The check itself did not work: axe did not load, or it was given something it cannot read. */
const failed = (error: unknown): A11yResult => ({
  status: 'error',
  count: 0,
  violations: [],
  incomplete: [],
  passes: [],
  error: { message: String((error as Error)?.message ?? error) },
});

/**
 * What a check is of: the args and globals the page had, in an order of their own, so that the same
 * ones set in another order are the same. The highlight is not part of it: it changes nothing in the story.
 */
const stateOf = ({ args, globals: { [HIGHLIGHT]: _, ...globals } }: PageState) =>
  JSON.stringify(
    [args, globals].map((values) => Object.entries(values).sort(([a], [b]) => a.localeCompare(b))),
  );

/**
 * What the last check found, in which run and which state of the story. `changed`: what the page
 * has said about whether the story is still in that state, and nothing yet for a check that was
 * not reported.
 */
let found: { run: number; state: string; result: A11yResult; changed?: boolean } | undefined;

async function afterEach({ parameters, abortSignal }: StoryContext) {
  const a11y: A11yParameters = parameters.a11y ?? {};
  if (a11y.test === 'off') return;
  await painted(abortSignal);
  const checked = checking.then(() => {
    if (abortSignal.aborted) return undefined;
    // The state as the check starts: args that arrive while axe reads the page are not what it found.
    const state = stateOf(channel.state());
    return check(a11y)
      .then((results) => resultOf(results, a11y.test), failed)
      .then((result) => ({ state, result }));
  });
  checking = checked;
  // A story that is replaced does not wait for its check, and what that finds is nobody's.
  const last = await Promise.race([
    checked,
    new Promise<void>((resolve) =>
      abortSignal.addEventListener('abort', () => resolve(), { once: true }),
    ),
  ]);
  if (!last || abortSignal.aborted) return;
  found = { run: channel.run(), ...last };
  show();
}

const COLOURS: Record<A11yList, string> = {
  violations: '#d43900',
  incomplete: '#955b1e',
  passes: '#2a7d2e',
};
// A style sheet of the page's own: the elements are found by their selectors, so nothing of the story is touched.
const sheet = new CSSStyleSheet();
document.adoptedStyleSheets.push(sheet);

/** The element the page last scrolled to: a state that says it again scrolls nowhere. */
let jumped: string | undefined;

/**
 * Says what the last check found, and draws the highlight the page's state asks for from it. Other
 * args or globals are shown and not checked again: what was found is then of what the story was
 * before, a selector of then could find anything now, and so nothing is drawn. The page says that
 * with the fact itself (`changed`), and takes it back when the story is as it was checked.
 */
function show() {
  const state = channel.state();
  // A run that starts says nothing of the one before, and gets no line from what that found.
  const last = found?.run === channel.run() ? found : undefined;
  const changed = last !== undefined && last.state !== stateOf(state);
  if (last && last.changed !== changed) {
    last.changed = changed;
    channel.report(a11yResult, changed ? { ...last.result, changed } : last.result);
  }
  const { list, rule, element } = (state.globals[HIGHLIGHT] ?? {}) as Partial<A11yHighlight>;
  const rules = (list && last && !changed && last.result[list]) || [];
  // Without a rule: every rule of the list. With an element: that one of the rule.
  const nodes = rules
    .filter(({ id }) => rule === undefined || id === rule)
    .flatMap(({ nodes }) =>
      element === undefined ? nodes : nodes[element] === undefined ? [] : [nodes[element]],
    );
  // An element inside a shadow tree or a frame has a selector per tree, and a style sheet of the page reaches the first tree only.
  const selectors = nodes.flatMap(({ target }) => (target.length === 1 ? target : []));
  // A rule per element: a selector the page cannot read then leaves the others their line.
  sheet.replaceSync(
    selectors
      .map(
        (selector) =>
          `${selector} { outline: 2px solid ${COLOURS[list!]} !important; outline-offset: 2px !important; box-shadow: 0 0 0 5px rgb(255 255 255 / 0.7) !important; }`,
      )
      .join('\n'),
  );
  // One element that was chosen is scrolled into view when it is chosen, and again when a new run
  // has found it. A selector the page cannot read scrolls nowhere: the style sheet skips it too.
  const chosen = element === undefined ? undefined : selectors[0];
  if (chosen !== undefined && chosen !== jumped)
    try {
      document.querySelector(chosen)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch {}
  jumped = chosen;
}
channel.onState(show);

/** Listed in a preview file, `addons: [a11y()]`: then `parameters.a11y` is checked in every meta and story made with it. */
export default () => definePreviewAddon<A11yTypes>({ afterEach });
