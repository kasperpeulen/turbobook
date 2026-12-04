// Checks on the accessibility addon: its half for the story page (`packages/addon-a11y/src/preview.ts`).
// Usage: node tools/a11y-check.ts [base] [--static] [--browser chrome|webkit]
//   base   http://localhost:6700/__turbobook for the dev server, http://localhost:6701 for a static build
//
// A story page is opened as a host that is not the manager meets it: alone, heard through a
// listener added before load. The same stories are then run outside a tab, through Vitest, and what
// the server keeps of that run must be the same. It prints JSON. `problems` should be empty.
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { chromium, webkit } from 'playwright-core';

import { a11yResult, type A11yResult, type A11yRule } from '../packages/addon-a11y/src/report.ts';
import {
  reports,
  storyPageUrl,
  type PageState,
  type ServerReport,
  type TestRun,
} from '../packages/turbobook/src/shared/contracts.ts';
import { valuesOf, type CoreFact, type Heard, type Notes } from './heard.ts';
import { project } from './project.ts';

/** A message of the story page, with the time it was heard. */
type Said = Heard<CoreFact | A11yResult> & { at: number };
type AxeRun = (...args: unknown[]) => Promise<unknown>;
/** What this script keeps on a story page. */
declare const window: Window &
  typeof globalThis & {
    __heard: Said[];
    /** By run: when its story was put on the page, and when axe was asked to look. */
    __renderedAt: Record<number, number>;
    __checkStarted: Record<number, number>;
    /** When the browser made a frame. */
    __frames: number[];
    __paintedFirst(run: number): boolean;
    __slow?: number;
    __noNavigation?: boolean;
    __mark?: string;
  };

const args = process.argv.slice(2);
const base = args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6700/__turbobook';
const browserName = args.includes('--browser') ? args[args.indexOf('--browser') + 1] : 'chrome';
const origin = new URL(base).origin;
/** A static build answers from files, and was run when it was built. */
const isStatic = args.includes('--static');
/** The contract's URL of a story page, without the origin. */
const pageUrl = (storyId: string, query: Partial<Pick<PageState, 'args' | 'globals'>> = {}) =>
  storyPageUrl(new URL(base).pathname.replace(/\/$/, ''), {
    storyId,
    args: {},
    globals: {},
    ...query,
  });

const browser = await (browserName === 'webkit'
  ? webkit.launch()
  : chromium.launch({ channel: 'chrome' }));
const out: Notes = { browser: `${browserName} ${browser.version()}`, base };
const problems: string[] = [];
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (!ok) problems.push(detail === undefined ? name : `${name}: ${JSON.stringify(detail)}`);
  return ok;
};

// The width a run outside a tab runs a story at, so both see the same page.
const context = await browser.newContext({ viewport: { width: 958, height: 800 } });
const page = await context.newPage();
const requests: string[] = [];
page.on('request', (request) => requests.push(request.url()));
await page.addInitScript(() => {
  window.__heard = [];
  // When the story of a run was put on the page, when the browser made a frame, and when axe was asked to look.
  window.__renderedAt = {};
  window.__frames = [];
  window.__checkStarted = {};
  const post = window.postMessage.bind(window) as (...args: unknown[]) => void;
  window.postMessage = (message: Said | null, ...rest: unknown[]) => {
    if (
      message?.turbobook === 2 &&
      message.kind === 'core/render' &&
      message.value?.phase === 'rendered'
    )
      window.__renderedAt[message.run] = performance.now();
    return post(message, ...rest);
  };
  const frame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) =>
    frame((time) => (window.__frames.push(performance.now()), callback(time)));
  /** Whether the browser made a frame between the story being put on the page and its check. */
  window.__paintedFirst = (run) =>
    window.__frames.some(
      (at) => at >= window.__renderedAt[run] && at <= window.__checkStarted[run],
    );
  window.addEventListener(
    'message',
    (event: MessageEvent<Heard<CoreFact | A11yResult> | null>) =>
      event.data?.turbobook === 2 && window.__heard.push({ ...event.data, at: performance.now() }),
  );
  let axe: object | undefined;
  Object.defineProperty(window, 'axe', {
    configurable: true,
    get: () => axe,
    // axe puts itself on the window first and gets its `run` after that.
    set(value: object) {
      axe = value;
      let run: AxeRun | undefined;
      // `__slow` makes a check take that much longer, for the case of a story that is replaced meanwhile.
      const marked: AxeRun = async (...args) => {
        window.__checkStarted[window.__heard.at(-1)!.run] = performance.now();
        if (window.__slow) await new Promise((resolve) => setTimeout(resolve, window.__slow));
        return run!.apply(value, args);
      };
      Object.defineProperty(value, 'run', {
        configurable: true,
        get: () => run && marked,
        set: (next: AxeRun) => {
          run = next;
        },
      });
    },
  });
});
// axe's own script: a prepared dependency of the dev server (`…/deps/axe-core.js?v=…`), a chunk of a build (`assets/axe-<hash>.js`).
const AXE = /\/axe(-core)?[\w.-]*\.js(\?|$)/;
const ended = () =>
  window.__heard.some(
    (message) => message.value?.phase === 'played' || message.value?.phase === 'failed',
  );
/** A fresh page for a story. Resolves to what its run said. */
const run = async (storyId: string, query?: Record<string, unknown>) => {
  requests.length = 0;
  await page.goto(origin + pageUrl(storyId, query));
  await page.waitForFunction(ended);
  await page.waitForTimeout(150);
  const messages = await page.evaluate(() => window.__heard);
  // The height is said whenever it changes, and steps and calls as they happen: the order of the rest is what is looked at.
  // Of the reports of other addons, none: what they say, and when, is theirs.
  const said = messages
    .filter(
      (message) =>
        message.type === 'report' &&
        !['core/height', 'core/steps', 'actions/calls'].includes(message.kind!) &&
        /^(core|a11y)\//.test(message.kind!),
    )
    .map((message) => (message.kind === 'core/render' ? message.value?.phase : message.kind));
  return {
    messages,
    said,
    a11y: valuesOf(messages, a11yResult),
    render: valuesOf(messages, reports.render).at(-1)!,
    axeAsked: requests.some((url) => AXE.test(url)),
  };
};
const ids = (rules: A11yRule[]) => rules.map((rule) => rule.id);
const CONTRAST = { list: 'violations', rule: 'color-contrast' };

// 1. A story with nothing wrong: one result, after the story is shown and before the run is over.
let ran = await run('fixture-notice--default');
let [result] = ran.a11y;
out.passes = {
  said: ran.said,
  status: result?.status,
  count: result?.count,
  violations: ids(result?.violations ?? []),
  incomplete: ids(result?.incomplete ?? []),
  passes: ids(result?.passes ?? []),
  rule: result?.passes.find((rule) => rule.id === 'button-name'),
};
check(
  'passes: one result, between rendered and played',
  ran.a11y.length === 1 && ran.said.join() === 'loading,core/prepared,rendered,a11y/result,played',
  ran.said,
);
check(
  'passes: success, with no rule failed and the rules that passed',
  result?.status === 'success' &&
    result.count === 0 &&
    result.violations.length === 0 &&
    result.passes.length > 5,
  out.passes,
);
check(
  'passes: a rule says what it asks, where it is explained, and on which elements',
  out.passes.rule?.help === 'Buttons must have discernible text' &&
    /^https:\/\/dequeuniversity\.com\/rules\/axe\/[\d.]+\/button-name/.test(
      out.passes.rule.helpUrl,
    ) &&
    out.passes.rule.tags.includes('wcag2a') &&
    out.passes.rule.total === 1 &&
    JSON.stringify(out.passes.rule.nodes) === '[{"target":["button"]}]',
  out.passes.rule,
);
check(
  'passes: no rule about a whole page is asked of a story',
  !['landmark-one-main', 'page-has-heading-one', 'region', 'document-title', 'html-has-lang'].some(
    (id) => [...out.passes.violations, ...out.passes.passes, ...out.passes.incomplete].includes(id),
  ),
  out.passes,
);

// 2. The check does not hold up the first paint: axe is asked for, and asked to look, after the story was painted.
out.timing = await page.evaluate((AXE) => {
  const paint = performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
  const axe = performance
    .getEntriesByType('resource')
    .find((entry) => new RegExp(AXE).test(entry.name))?.startTime;
  return {
    rendered: Math.round(window.__renderedAt[1]),
    axeAskedFor: axe && Math.round(axe),
    firstPaint: paint && Math.round(paint),
    checkStarted: Math.round(window.__checkStarted[1]),
    frameBetween: window.__paintedFirst(1),
  };
}, AXE.source);
// What this proves: the check asks for a frame and takes one before it looks, and axe is not asked for
// before the story is on the page. That the first paint is where it was is a measurement: `tools/run-cost.ts`.
check(
  'first paint: axe is asked for once the story is on the page, and looks a frame later',
  out.timing.axeAskedFor >= out.timing.rendered && out.timing.frameBetween,
  out.timing,
);
// WebKit does not say when it painted.
check(
  'first paint: it is there before the check starts',
  out.timing.firstPaint === undefined || out.timing.checkStarted > out.timing.firstPaint,
  out.timing,
);

// 3. A finding that is only there once the play function has run: the check comes after it.
ran = await run('fixture-notice--hard-to-read');
[result] = ran.a11y;
out.finding = {
  said: ran.said,
  status: result?.status,
  count: result?.count,
  violation: result?.violations[0],
};
check(
  'finding: the check comes after the test',
  out.finding.said.join() === 'loading,core/prepared,rendered,core/test,a11y/result,played',
  out.finding.said,
);
check(
  'finding: a warning, with the rule, the element and what is wrong with it',
  result?.status === 'warning' &&
    result.count === 1 &&
    result.violations.length === 1 &&
    out.finding.violation.id === 'color-contrast' &&
    out.finding.violation.impact === 'serious' &&
    out.finding.violation.total === 1 &&
    out.finding.violation.nodes.length === 1 &&
    out.finding.violation.nodes[0].target.join() === 'p' &&
    out.finding.violation.nodes[0].html.startsWith('<p style=') &&
    /insufficient color contrast/.test(out.finding.violation.nodes[0].summary),
  out.finding,
);
check(
  'finding: the run itself did not fail',
  ran.render.phase === 'played' && ran.render.status === undefined,
  ran.render,
);
const hardToRead = result;

// 4. A story has its say: a finding is an error, the story is not checked, a rule is switched off.
ran = await run('fixture-notice--hard-to-read-is-an-error');
out.isAnError = { status: ran.a11y[0]?.status, count: ran.a11y[0]?.count, phase: ran.render.phase };
check(
  'parameters: with `test: error` a finding is an error, and the run still did not fail',
  out.isAnError.status === 'error' && out.isAnError.count === 1 && out.isAnError.phase === 'played',
  out.isAnError,
);
ran = await run('fixture-notice--not-checked');
out.notChecked = { results: ran.a11y.length, axeAsked: ran.axeAsked, phase: ran.render.phase };
check(
  'parameters: with `test: off` nothing is reported, and axe is not even asked for',
  out.notChecked.results === 0 && !out.notChecked.axeAsked && out.notChecked.phase === 'played',
  out.notChecked,
);
ran = await run('fixture-notice--contrast-not-asked');
out.ruleOff = {
  status: ran.a11y[0]?.status,
  hasRule: (['violations', 'incomplete', 'passes'] as const).some((list) =>
    ids(ran.a11y[0]?.[list] ?? []).includes('color-contrast'),
  ),
};
check(
  'parameters: a rule that is switched off is in no list',
  out.ruleOff.status === 'success' && !out.ruleOff.hasRule,
  out.ruleOff,
);

// 5. What a rule cannot decide is a list of its own, and no finding.
ran = await run('fixture-notice--cannot-be-decided');
out.undecided = {
  status: ran.a11y[0]?.status,
  incomplete: ran.a11y[0]?.incomplete.map((rule) => ({
    id: rule.id,
    target: rule.nodes[0].target.join(),
    summary: rule.nodes[0].summary,
  })),
};
check(
  'undecided: the rule is in `incomplete` with its element and why, and the story is not marked',
  out.undecided.status === 'success' &&
    out.undecided.incomplete?.[0]?.id === 'color-contrast' &&
    out.undecided.incomplete[0].target === 'p' &&
    /background/.test(out.undecided.incomplete[0].summary),
  out.undecided,
);

// 5b. A rule lists the first 50 of its elements, and says how many it has: a page with a thousand
// cells does not make a report of a megabyte. Here 120 buttons are put next to the story before it runs again.
await page.goto(origin + pageUrl('fixture-notice--default'));
await page.waitForFunction(ended);
await page.evaluate(() => {
  for (let i = 0; i < 120; i++)
    document.body.append(
      Object.assign(document.createElement('button'), { textContent: `Extra ${i}` }),
    );
  window.__heard.length = 0;
  // A fresh page would not have the buttons, so the story runs again in this one.
  if (window.navigation)
    window.navigation.reload({ info: { turbobook: 2 } }).finished?.catch(() => {});
  else window.__noNavigation = true;
});
if (!(await page.evaluate(() => window.__noNavigation))) {
  await page.waitForFunction(ended);
  const many = (
    await page.evaluate(
      () => window.__heard.find((message) => message.kind === 'a11y/result')!.value!,
    )
  ).passes!.find((rule) => rule.id === 'button-name')!;
  out.many = { total: many.total, listed: many.nodes.length };
  check(
    'a rule with many elements lists fifty of them, and says how many there are',
    many.total === 121 && many.nodes.length === 50,
    out.many,
  );
}

// 6. A test that failed leaves a story to check; a story that never came up does not.
ran = await run('fixture-subscribe--fails-an-assertion');
out.afterFailedTest = { said: ran.said, status: ran.a11y[0]?.status, during: ran.render.during };
check(
  'after a test that failed the story is checked all the same',
  out.afterFailedTest.said.join() ===
    'loading,core/prepared,rendered,core/test,a11y/result,failed' &&
    out.afterFailedTest.during === 'play',
  out.afterFailedTest,
);
ran = await run('fixture-greeting--throws');
check(
  'a story that threw while rendering is not checked',
  ran.a11y.length === 0 && ran.render.phase === 'failed',
  ran.said,
);

// 7. Highlighting is state: a global in the page's URL, for one finding. No message goes down.
const outline = (selector: string) =>
  page
    .locator(`#turbobook-root ${selector}`)
    .evaluate(
      (element) =>
        `${getComputedStyle(element).outlineStyle} ${getComputedStyle(element).outlineColor}`,
    );
ran = await run('fixture-notice--hard-to-read', { globals: { a11yHighlight: CONTRAST } });
out.highlight = { finding: { p: await outline('p'), button: await outline('button') } };
check(
  'highlight: the element of the finding has a line around it, and no other',
  out.highlight.finding.p === 'solid rgb(212, 57, 0)' &&
    !out.highlight.finding.button.startsWith('solid'),
  out.highlight.finding,
);
if (process.env.SHOTS)
  await page.screenshot({
    path: `${process.env.SHOTS}/a11y-highlight-finding.png`,
    clip: { x: 0, y: 0, width: 520, height: 200 },
  });
if (await page.evaluate(() => Boolean(window.navigation))) {
  const show = async (query: Record<string, unknown>) => {
    await page.evaluate(
      (url) =>
        void window.navigation
          .navigate(url, { history: 'replace', info: { turbobook: 2 } })
          .finished?.catch(() => {}),
      pageUrl('fixture-notice--hard-to-read', query),
    );
    await page.waitForTimeout(150);
  };
  await page.evaluate(() => (window.__mark = 'same document'));
  // Another finding of the same check: a rule that passed, in its own colour.
  await show({ globals: { a11yHighlight: { list: 'passes', rule: 'button-name' } } });
  out.highlight.passed = { p: await outline('p'), button: await outline('button') };
  if (process.env.SHOTS)
    await page.screenshot({
      path: `${process.env.SHOTS}/a11y-highlight-passed.png`,
      clip: { x: 0, y: 0, width: 520, height: 200 },
    });
  await show({ globals: { a11yHighlight: { list: 'violations', rule: 'no-such-rule' } } });
  out.highlight.unknown = { p: await outline('p'), button: await outline('button') };
  await show({});
  out.highlight.none = { p: await outline('p'), button: await outline('button') };
  out.highlight.state = await page.evaluate(() => ({
    sameDocument: window.__mark === 'same document',
    runs: window.__heard.at(-1)!.run,
    checks: window.__heard.filter((message) => message.kind === 'a11y/result').length,
  }));
  check(
    'highlight: another finding moves the line',
    out.highlight.passed.button === 'solid rgb(42, 125, 46)' &&
      !out.highlight.passed.p.startsWith('solid'),
    out.highlight.passed,
  );
  check(
    'highlight: a finding the check did not make, or none, draws nothing',
    [out.highlight.unknown, out.highlight.none].every(
      (lines) => !lines.p.startsWith('solid') && !lines.button.startsWith('solid'),
    ),
    out.highlight,
  );
  check(
    'highlight: all in one run of one document, without another check',
    out.highlight.state.sameDocument &&
      out.highlight.state.runs === 1 &&
      out.highlight.state.checks === 1,
    out.highlight.state,
  );

  // 8. A story that is replaced while its check is under way does not wait for it, and what that
  // check finds is nobody's. The story after it is checked when the check before it is over.
  await page.goto(origin + pageUrl('fixture-notice--default'));
  await page.waitForFunction(ended);
  await page.evaluate(() => {
    window.__mark = 'same document';
    window.__heard.length = 0;
    window.__slow = 500;
  });
  const go = (storyId: string) =>
    page.evaluate(
      (url) => (
        window.navigation
          .navigate(url, { history: 'replace', info: { turbobook: 2 } })
          .finished?.catch(() => {}),
        performance.now()
      ),
      pageUrl(storyId),
    );
  await go('example-page--logged-out');
  await page.waitForFunction(() => 2 in window.__checkStarted);
  await page.evaluate(() => (window.__slow = 0));
  const replacedAt = await go('fixture-notice--hard-to-read');
  await page.waitForFunction(() =>
    window.__heard.some(
      (message) =>
        message.storyId === 'fixture-notice--hard-to-read' && message.value?.phase === 'played',
    ),
  );
  await page.waitForTimeout(300);
  out.replaced = await page.evaluate((replacedAt) => {
    const after = (find: (message: Said) => unknown) =>
      Math.round(window.__heard.find(find)!.at - replacedAt);
    return {
      results: window.__heard
        .filter((message) => message.kind === 'a11y/result')
        .map((message) => ({
          storyId: message.storyId,
          run: message.run,
          violations: message.value!.violations!.map((rule) => rule.id),
        })),
      shownAfterMs: after((message) => message.run === 3 && message.value?.phase === 'rendered'),
      checkedAfterMs: after((message) => message.run === 3 && message.kind === 'a11y/result'),
      sameDocument: window.__mark === 'same document',
      // The story before it arrived in place, with axe already there: its check waited for a frame too.
      frameBeforeCheckInPlace: window.__paintedFirst(2),
    };
  }, replacedAt);
  check(
    'replaced: one result, of the story that stayed, and it is that story’s',
    out.replaced.sameDocument &&
      JSON.stringify(out.replaced.results) ===
        JSON.stringify([
          { storyId: 'fixture-notice--hard-to-read', run: 3, violations: ['color-contrast'] },
        ]),
    out.replaced,
  );
  check(
    'replaced: the next story is shown without waiting for the check before it, and checked after it',
    out.replaced.shownAfterMs < 250 && out.replaced.checkedAfterMs > out.replaced.shownAfterMs,
    out.replaced,
  );
  check(
    'a story that arrives in place is painted before it is checked',
    out.replaced.frameBeforeCheckInPlace,
    out.replaced,
  );
}
await browser.close();

// 9. Dev only: a run outside a tab, through Vitest, hears the same result as a tab, and the server
// keeps it. A static build ran every story when it was built; its answers say how it went, not the whole result.
if (!isStatic) {
  const RUN = ['fixture-notice--hard-to-read', 'fixture-notice--not-checked'];
  await fetch(`${base}/api/tests/run.json`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ storyIds: RUN }),
  });
  const until = Date.now() + 60_000;
  while (
    ((await (await fetch(`${base}/api/tests.json`)).json()) as TestRun).running &&
    Date.now() < until
  )
    await new Promise((resolve) => setTimeout(resolve, 100));
  // The server writes what it keeps at most once a second.
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const store: ServerReport[] = JSON.parse(
    readFileSync(path.join(project, 'node_modules/.cache/turbobook/reports.json'), 'utf8'),
  );
  const [heardByRun, off] = RUN.map((storyId) =>
    store.filter((report) => report.storyId === storyId),
  );
  const kept = heardByRun.find((report) => report.kind === a11yResult.kind)?.value as
    | A11yResult
    | undefined;
  // The run is Chrome. A tab of another engine finds the same rules, and writes an element a little differently.
  const comparable = (found: A11yResult | undefined) =>
    JSON.stringify(
      browserName === 'chrome'
        ? found
        : found &&
            (['violations', 'incomplete', 'passes'] as const).map((list) => ids(found[list])),
    );
  out.run = {
    kinds: heardByRun
      .map((report) => report.kind)
      .filter((kind) => /^(core|a11y)\//.test(kind))
      .sort(),
    sameAsTheTab: comparable(kept) === comparable(hardToRead),
    bytes: JSON.stringify(kept ?? null).length,
    notChecked: off.map((report) => report.kind).sort(),
  };
  check(
    'a run: the same result as in a tab, kept as a fact next to the summary of the test',
    out.run.sameAsTheTab &&
      out.run.kinds.join() === 'a11y/result,core/height,core/prepared,core/render,core/test',
    out.run,
  );
  check(
    'a run: a story that is not checked has no result there either',
    !out.run.notChecked.includes(a11yResult.kind) && out.run.notChecked.includes(reports.test.kind),
    out.run.notChecked,
  );
}

out.problems = problems;
console.log(JSON.stringify(out, null, 2));
process.exitCode = problems.length > 0 ? 1 : 0;
