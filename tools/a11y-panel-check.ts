// The Accessibility panel: what a check found in the first HTML and alive, the three lists, a rule
// with its elements and what to do about it, the tab, the highlight of one finding and of all of
// them against the story, what the panel says after the story changed and of a page with other
// args, and a story nothing is known of.
// Usage: node tools/a11y-panel-check.ts [base] [--static] [--browser chrome|webkit]      base: http://localhost:6700/__turbobook (dev) or http://localhost:6701 (static)
// Prints JSON. `failed` and `problems` should be empty.
import { chromium, webkit, type Locator } from 'playwright-core';

import type { A11yList, A11yResult } from '../packages/addon-a11y/src/report.ts';
import {
  managerHref,
  parseManagerHref,
  parseStoryPageUrl,
  reports,
  type Args,
} from '../packages/turbobook/src/shared/contracts.ts';
import { askRun } from './ask-run.ts';
import type { CoreFact, Heard } from './heard.ts';

const args = process.argv.slice(2);
const base = args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6700/__turbobook';
const live = !args.includes('--static');
const browserName = args.includes('--browser') ? args[args.indexOf('--browser') + 1] : 'chrome';
const basename = new URL(base).pathname.replace(/\/$/, '');
// What the panel and the sidebar say of a story is what a run of it found: this asks for the
// stories it reads, the one tagged `!test` too.
await askRun(base, { files: ['src/stories/Notice.stories', 'src/stories/EventCard.stories'] });

/** A layout shift, as Chrome reports it. Not in TypeScript's own types of the DOM. */
type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean };
/** What this script keeps on the manager's page: the stories whose run is over, the layout shifts, and what moved. */
declare const window: Window &
  typeof globalThis & { __ended: string[]; __shifts: number[]; __moved: string[] };
/** What the endpoint of the addon answers (`packages/addon-a11y/src/api.ts`). */
type Answer = { result: A11yResult | null };

const browser = await (browserName === 'webkit'
  ? webkit.launch()
  : chromium.launch({ channel: 'chrome' }));
const problems: string[] = [];
const passed: string[] = [];
const failed: object[] = [];

/** While a page is loaded with its scripts held back, what fails to load is meant to. */
let blocked = false;
async function open() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  // A tall panel, so a whole list is on screen.
  await context.addInitScript(() =>
    localStorage.setItem('turbobook:layout', JSON.stringify({ '--panel-height': '600px' })),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const meant = /\.stories|Failed to load resource/;
  page.on(
    'pageerror',
    (error) => meant.test(error.message) || problems.push(`pageerror: ${error.message}`),
  );
  page.on(
    'console',
    (message) =>
      message.type() === 'error' &&
      !blocked &&
      !meant.test(message.text()) &&
      problems.push(`console: ${message.text().slice(0, 300)}`),
  );
  await page.addInitScript((render) => {
    if (window.top !== window) return;
    // The stories whose run in this tab has said its last word, as the manager hears it.
    window.__ended = [];
    addEventListener(
      'message',
      ({ data }: MessageEvent<Heard<CoreFact> | null>) =>
        data?.turbobook === 2 &&
        data.kind === render &&
        /played|failed/.test(data.value?.phase ?? '') &&
        window.__ended.push(data.storyId),
    );
    window.__shifts = [];
    try {
      new PerformanceObserver((list) =>
        window.__shifts.push(
          ...(list.getEntries() as LayoutShift[])
            .filter((entry) => !entry.hadRecentInput)
            .map((entry) => entry.value),
        ),
      ).observe({ type: 'layout-shift', buffered: true });
    } catch {
      // Only Chromium reports layout shifts. The boxes are compared in every browser.
    }
  }, reports.render.kind);
  return page;
}
let page = await open();
process.on('uncaughtException', async (error) => {
  problems.push(
    `stopped after "${passed.at(-1)}": ${error.message.split('\n').slice(0, 3).join(' ')}`,
  );
  console.log(
    JSON.stringify(
      { base, browser: browserName, live, passed: passed.length, failed, problems },
      null,
      2,
    ),
  );
  await browser.close();
  process.exit(1);
});

async function expect(name: string, read: () => unknown, expected: unknown) {
  const deadline = Date.now() + 6000;
  let actual: unknown;
  do {
    actual = await Promise.resolve()
      .then(read)
      .catch((error: Error) => `threw: ${error.message.split('\n')[0]}`);
    if (JSON.stringify(actual) === JSON.stringify(expected)) return void passed.push(name);
    await new Promise((resolve) => setTimeout(resolve, 50));
  } while (Date.now() < deadline);
  failed.push({ name, expected, actual });
}

const json = async (address: string): Promise<Answer> =>
  (await fetch(`${base}/api/${address}.json`)).json();
/** What the check found in a story, as the server says it. This script is about stories the server has checked. */
const found = async (storyId: string) => (await json(`a11y/${storyId}`)).result!;
/** The contract's URL of a story, with a panel open and these args. */
const at = (storyId: string, panel = 'accessibility', args: Args = {}) =>
  new URL(managerHref(basename, { kind: 'story', storyId, panel, args, globals: {} }), base).href;
/** The same page with other args. */
const withArgs = (storyId: string, args: Args) => at(storyId, 'accessibility', args);
/** The panel whose tab is the open one. */
const openTab = () =>
  page
    .locator('.turbobook-tab[aria-current=page]')
    .evaluateAll((tabs) => tabs.map((tab) => tab.firstChild?.textContent));
/** Opens a story, and waits until the page is alive and the story's run in the tab is over. */
const go = async (storyId: string, panel?: string) => {
  await page.goto(at(storyId, panel), { waitUntil: 'load' });
  await page.waitForFunction(
    (id) => window.__turbobookHydrated && window.__ended.includes(id),
    storyId,
  );
};
const story = () => page.frameLocator('iframe[data-story-frame]');
const panel = () => page.getByTestId('a11y');
/** The three lists and how many rules each has, as its tab says it. `null`: its tab says nothing. */
const counts = () =>
  panel()
    .getByRole('tab')
    .evaluateAll((tabs) =>
      tabs.map((tab): [string | null, string | null, boolean] => [
        tab.firstChild!.textContent,
        tab.lastElementChild!.textContent || null,
        tab.getAttribute('aria-selected') === 'true',
      ]),
    );
/** A rule as a list shows it: its name, how bad it is, how many elements, and whether it is open. */
type Shown = [id: string | undefined, impact: string | null, total: number, open: boolean];
/** Every rule of the list that is open. */
const rules = () =>
  panel()
    .getByTestId('a11y-rule')
    .evaluateAll((rules) =>
      rules.map((rule): Shown => [
        rule.dataset.rule,
        rule.querySelector('.capitalize')?.textContent ?? null,
        Number(rule.querySelector('[data-testid=a11y-total]')!.firstChild!.textContent),
        rule.querySelector('[aria-expanded]')!.getAttribute('aria-expanded') === 'true',
      ]),
    );
const rule = (id: string) => panel().locator(`[data-rule="${id}"]`);
const boxes = () =>
  page
    .locator('a.turbobook-tab, [data-testid=a11y] [role=tab], [data-testid=a11y-rule]')
    .evaluateAll((parts) =>
      parts.map((part) => [
        part.dataset.rule ?? part.firstChild!.textContent,
        ...Object.values<number>(part.getBoundingClientRect().toJSON()).slice(0, 4).map(Math.round),
      ]),
    );
/** What the Accessibility tab of the panel bar says: its count and its status. */
const tabSays = () =>
  page
    .locator('a.turbobook-tab', { hasText: 'Accessibility' })
    .locator('.turbobook-fact')
    .evaluate((fact) => [fact.textContent, fact.dataset.status ?? null]);
/** The highlight the story page was given: the story's own global, in the URL of its frame. */
const highlight = () =>
  page
    .locator('iframe[data-story-frame]')
    .evaluate((element: HTMLIFrameElement) => element.contentWindow!.location.href)
    .then((href) => parseStoryPageUrl(basename, href)?.globals.a11yHighlight ?? null);
/** Whether the button that highlights is pressed: of a rule, or of the list that is open. */
const pressed = (within: Locator, name = 'Highlight color-contrast in the story') =>
  within.getByRole('button', { name }).getAttribute('aria-pressed');
/** How many elements of the story have a line around them. */
const lined = (selector = '*') =>
  story()
    .locator(`#turbobook-root ${selector}`)
    .evaluateAll(
      (elements) =>
        elements.filter((element) => getComputedStyle(element).outlineStyle === 'solid').length,
    );
const scripts = /\.m?js(\?|$)|\/@m\/|\/@id\/|\/@fs\/|\.tsx?(\?|$)/;

const HARD = 'fixture-notice--hard-to-read';
const CARD = 'example-eventcard--filled';
/** The rules of a list as the panel should show them, all closed. */
const of = (result: A11yResult, list: A11yList) =>
  result[list].map(({ id, impact, total }): Shown => [id, impact ?? null, total, false]);

// ───────────── The first HTML, and the same page alive ─────────────
{
  const result = await found(HARD);
  await expect(
    'the server has what the check found',
    () => [result.status, result.violations.map(({ id }) => id)],
    ['warning', ['color-contrast']],
  );
  /** What the panel shows of what the server's check found, and what its tab says. */
  const shown = {
    counts: [
      ['Violations', String(result.violations.length), true],
      ['Passes', String(result.passes.length), false],
      ['Inconclusive', String(result.incomplete.length), false],
    ],
    rules: of(result, 'violations'),
    tab: ['1', 'warning'],
  };
  blocked = true;
  await page.route(scripts, (route) => route.abort());
  await page.goto(at(HARD), { waitUntil: 'load' });
  const first = {
    counts: await counts(),
    rules: await rules(),
    boxes: await boxes(),
    tab: await tabSays(),
    open: await openTab(),
  };
  await page.unroute(scripts);
  blocked = false;
  // A dev server renders the panel the URL names. A file server cannot read `?panel=`: the first
  // HTML of a static page has the first panel, and this one is there once the page has come to life.
  if (live)
    await expect(
      'the first HTML has the three lists with their counts, and the rules that failed',
      () => [first.counts, first.rules],
      [shown.counts, shown.rules],
    );
  else
    await expect('the first HTML of a static page has the first panel', () => first.open, [
      'Controls',
    ]);
  await expect(
    'and the tab says how many rules failed, as a warning, whichever panel is open',
    () => first.tab,
    shown.tab,
  );
  await go(HARD);
  await expect('alive, the tab of the panel the URL names is the open one', openTab, [
    'Accessibility',
  ]);
  // The same engine finds the same. Another engine can decide a rule that Chrome, which runs Vitest's runs, could not, so only the rules that failed are compared there.
  if (browserName === 'chrome')
    await expect(
      'alive, the tab’s own check says the same',
      async () => [await counts(), await rules(), await tabSays()],
      [shown.counts, shown.rules, shown.tab],
    );
  else
    await expect(
      'alive, the tab’s own check finds the same rule',
      async () => [(await rules()).map(([id]) => id), await tabSays()],
      [['color-contrast'], shown.tab],
    );
  if (live) await expect('and nothing moved: no tab, no list, no rule', boxes, first.boxes);
  await expect('the browser saw no layout shift', () => page.evaluate(() => window.__shifts), []);
  await expect(
    'hydration found nothing to repair',
    () => page.evaluate(() => window.__turbobookRecoverable),
    [],
  );

  // ───────────── A rule, its elements, and what to do about it ─────────────
  const [contrast] = result.violations;
  await rule('color-contrast').getByRole('button', { expanded: false }).click();
  await expect(
    'a rule opens: what it asks for, and where to read how to fix it',
    async () => [
      await rule('color-contrast').locator('p').first().innerText(),
      await rule('color-contrast').getByRole('link').getAttribute('href'),
    ],
    [`${contrast.description}. How to fix it`, contrast.helpUrl],
  );
  await expect(
    'its elements: where each is, how it is written, and what is wrong with it',
    () =>
      rule('color-contrast')
        .getByTestId('a11y-element')
        .evaluateAll((elements) =>
          elements.map((element) =>
            ['code', 'pre', 'p'].map((part) => element.querySelector(part)?.textContent),
          ),
        ),
    contrast.nodes.map((node) => [node.target.join(' » '), node.html, node.summary]),
  );

  // ───────────── One element: jump to it, and a link to it ─────────────
  await rule('color-contrast').getByRole('button', { name: 'Jump to element' }).first().click();
  await expect(
    'jump to an element: the story page is given that element of the rule, and draws a line around it alone',
    async () => [await highlight(), await lined()],
    [{ list: 'violations', rule: 'color-contrast', element: 0 }, 1],
  );
  await expect(
    'the rule as a whole is not highlighted',
    () => pressed(rule('color-contrast')),
    'false',
  );
  await rule('color-contrast').getByRole('button', { name: 'Jump to element' }).first().click();
  await expect('again: off', async () => [await highlight(), await lined()], [null, 0]);
  await page
    .context()
    .grantPermissions(['clipboard-read', 'clipboard-write'])
    .catch(() => {});
  if (browserName === 'chrome') {
    await rule('color-contrast').getByRole('button', { name: 'Copy link' }).first().click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    await expect(
      'copy link: this page, with the element as `?a11y=`',
      () => new URL(copied).searchParams.get('a11y'),
      'violations.color-contrast.1',
    );
    // That link, without the page's scripts: the dev server has the rule open. A file server cannot read a query.
    if (live) {
      blocked = true;
      await page.route(scripts, (route) => route.abort());
      await page.goto(copied, { waitUntil: 'load' });
      await expect(
        'a link to an element: the server renders its rule open',
        async () => (await rules()).find(([id]) => id === 'color-contrast')?.[3],
        true,
      );
      await page.unroute(scripts);
      blocked = false;
    }
    await page.goto(copied, { waitUntil: 'load' });
    await page.waitForFunction(
      (id) => window.__turbobookHydrated && window.__ended.includes(id),
      HARD,
    );
    await expect(
      'alive: the rule is open, the element is chosen in the story, and the parameter leaves the URL',
      async () => [
        (await rules()).find(([id]) => id === 'color-contrast')?.[3],
        await highlight(),
        await lined(),
        new URL(page.url()).searchParams.has('a11y'),
      ],
      [true, { list: 'violations', rule: 'color-contrast', element: 0 }, 1, false],
    );
    await rule('color-contrast').getByRole('button', { name: 'Jump to element' }).first().click();
  }

  // ───────────── The highlight ─────────────
  await expect(
    'nothing is highlighted before anyone asks',
    async () => [await highlight(), await lined()],
    [null, 0],
  );
  await rule('color-contrast')
    .getByRole('button', { name: 'Highlight color-contrast in the story' })
    .click();
  await expect(
    'one finding: the story page is given its list and its rule, and draws a line around its element',
    async () => [await highlight(), await lined('p'), await lined()],
    [{ list: 'violations', rule: 'color-contrast' }, 1, 1],
  );
  await expect(
    'the manager’s own URL does not say it: a highlight is not for sharing',
    () => JSON.stringify(parseManagerHref(basename, page.url())).includes('a11yHighlight'),
    false,
  );
  await expect('its button says that it is on', () => pressed(rule('color-contrast')), 'true');
  await rule('color-contrast')
    .getByRole('button', { name: 'Highlight color-contrast in the story' })
    .click();
  await expect(
    'and off again',
    async () => [await highlight(), await lined(), await pressed(rule('color-contrast'))],
    [null, 0, 'false'],
  );

  // Every finding of a list, and the list that is open follows.
  await panel().getByRole('button', { name: 'Highlight violations in the story' }).click();
  await expect(
    'all of a list: the story page is given the list alone',
    async () => [await highlight(), await lined()],
    [{ list: 'violations' }, 1],
  );
  await panel()
    .getByRole('tab', { name: /Passes/ })
    .click();
  const { passes } = await found(HARD);
  if (browserName === 'chrome')
    await expect(
      'the other list: the rules that passed, each with its elements',
      async () => (await rules()).map(([id, , total]) => [id, total]),
      passes.map(({ id, total }) => [id, total]),
    );
  await expect(
    'and the highlight follows to that list',
    async () => [await highlight(), (await lined()) > 1],
    [{ list: 'passes' }, true],
  );
  await panel()
    .getByRole('tab', { name: /Inconclusive/ })
    .click();
  await expect(
    'a list with nothing in it: the highlight is of that list, and its button can still switch it off',
    async () => [
      await highlight(),
      await lined(),
      await pressed(panel(), 'Highlight inconclusive in the story'),
      await panel()
        .getByRole('button', { name: 'Highlight inconclusive in the story' })
        .isDisabled(),
    ],
    [{ list: 'incomplete' }, 0, 'true', false],
  );
  await panel().getByRole('button', { name: 'Highlight inconclusive in the story' }).click();
  await expect('off', async () => [await highlight(), await lined()], [null, 0]);
  // One rule that is highlighted goes with its list.
  await panel()
    .getByRole('tab', { name: /Violations/ })
    .click();
  await rule('color-contrast')
    .getByRole('button', { name: 'Highlight color-contrast in the story' })
    .click();
  await expect('one finding is highlighted', lined, 1);
  await panel()
    .getByRole('tab', { name: /Inconclusive/ })
    .click();
  await expect(
    'another list: the highlight of one rule goes with its list',
    async () => [await highlight(), await lined()],
    [null, 0],
  );
  await expect(
    'a list with nothing in it says so',
    () => panel().getByRole('tabpanel').locator('> p').innerText(),
    'Every rule could be decided.',
  );
}

// ───────────── A story with many findings, and a finding that is an error ─────────────
{
  await go(CARD);
  const result = await found(CARD);
  const [contrast] = result.violations;
  await panel().getByRole('button', { name: 'Highlight violations in the story' }).click();
  await expect('every element of the finding has a line', lined, contrast.total);
  await go('fixture-notice--hard-to-read-is-an-error');
  await expect('a story that says a finding is an error: its tab says so', tabSays, ['1', 'error']);
  await go('fixture-notice--default');
  await expect(
    'a story with no finding: its tab says none, and the list says no rule failed',
    async () => [await tabSays(), await panel().getByRole('tabpanel').locator('> p').innerText()],
    [['0', 'success'], 'No rule failed.'],
  );
  await go('fixture-notice--not-checked');
  await expect(
    'a story that is not checked says so, and its tab says nothing',
    async () => [
      await panel().getByText('This story is not checked').count(),
      await counts(),
      await page
        .locator('a.turbobook-tab', { hasText: 'Accessibility' })
        .locator('.turbobook-fact')
        .textContent(),
    ],
    [
      1,
      [
        ['Violations', null, true],
        ['Passes', null, false],
        ['Inconclusive', null, false],
      ],
      '',
    ],
  );
}

// ───────────── The story changed after it was checked ─────────────
// Other args or globals are shown and not checked again, so the findings are those of before. The
// story page says so, and draws no line from them.
{
  await go(HARD);
  await rule('color-contrast')
    .getByRole('button', { name: 'Highlight color-contrast in the story' })
    .click();
  await expect('a finding is highlighted', lined, 1);
  await page.getByRole('button', { name: /Theme/ }).click();
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  await expect(
    'another global: the panel says its findings are those of before',
    () => page.getByTestId('a11y-changed').innerText(),
    'The story changed after it was checked. These are the findings of before.\nRun it again',
  );
  await expect(
    'and the story draws no line: one of before could be around anything now',
    async () => [
      await lined(),
      await rule('color-contrast')
        .getByRole('button', { name: 'Highlight color-contrast in the story' })
        .isDisabled(),
    ],
    [0, true],
  );
  await page.evaluate(() => (window.__ended.length = 0));
  await page.getByTestId('a11y-changed').getByRole('button', { name: 'Run it again' }).click();
  await page.waitForFunction((id) => window.__ended.includes(id), HARD);
  await expect(
    'run again: the story is checked as it is now',
    () => page.getByTestId('a11y-changed').count(),
    0,
  );
  await expect(
    'and the panel says that its findings are of this page, not of the story as it is written',
    () => page.getByTestId('a11y-of-this-page').count(),
    1,
  );
}

// ───────────── A page with other args ─────────────
// The server's run is of the story as it is written. A page that shows it otherwise has findings
// of its own: the panel shows those and says so, and the sidebar keeps the status of the story as written.
{
  const result = await found(HARD);
  const other = withArgs(HARD, { quiet: false });
  blocked = true;
  await page.route(scripts, (route) => route.abort());
  await page.goto(other, { waitUntil: 'load' });
  const first = {
    counts: await counts(),
    rules: await rules(),
    note: await page.getByTestId('a11y-of-this-page').count(),
    open: await openTab(),
  };
  await page.unroute(scripts);
  blocked = false;
  if (live)
    await expect(
      'the first HTML of a page with other args has none of the server’s findings: they are of another story',
      () => first,
      {
        counts: [
          ['Violations', null, true],
          ['Passes', null, false],
          ['Inconclusive', null, false],
        ],
        rules: [],
        note: 0,
        open: ['Accessibility'],
      },
    );
  // A file server cannot read a query: a static build paints its first panel first, and the
  // story as it is written, as for the sidebar's filter.
  else
    await expect(
      'a static build paints its first panel first: a file server cannot read a query',
      () => first.open,
      ['Controls'],
    );
  await page.goto(other, { waitUntil: 'load' });
  await page.waitForFunction(
    (id) => window.__turbobookHydrated && window.__ended.includes(id),
    HARD,
  );
  if (!live) {
    // The frame of a static build starts as the story is written too, and is given the args once
    // the page is alive. When its check was under way by then, it is of the story as written: the
    // story page says that it changed since, and the story is run again.
    await page.waitForFunction(() =>
      document
        .querySelector<HTMLIFrameElement>('iframe[data-story-frame]')!
        .contentWindow!.location.search.includes('args='),
    );
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 200)));
    if ((await page.getByTestId('a11y-changed').count()) > 0) {
      await page.evaluate(() => (window.__ended.length = 0));
      await page.getByTestId('a11y-changed').getByRole('button', { name: 'Run it again' }).click();
      await page.waitForFunction((id) => window.__ended.includes(id), HARD);
    }
  }
  await expect(
    'the tab’s own check fills the panel: with this arg nothing is hard to read',
    async () => [(await counts())[0], await tabSays()],
    [
      ['Violations', '0', true],
      ['0', 'success'],
    ],
  );
  await expect(
    'the panel says which story its findings are of',
    () => page.getByTestId('a11y-of-this-page').innerText(),
    'These are the findings of the story as this page shows it, with other args or globals. The sidebar says how the story went as it is written.',
  );
  await expect(
    'and the sidebar keeps saying how the story as it is written went',
    () =>
      page
        .getByRole('treeitem', { name: 'Hard To Read', exact: true })
        .locator('.turbobook-mark')
        .getAttribute('data-status'),
    result.status,
  );
}

// ───────────── A run that is over without a check ─────────────
// A story that fails before its check, or is not checked any more, says nothing of one. The frame
// is made to say what such a run says. On a page with other args, so that nothing of the server's
// takes the place of what goes.
{
  await page.goto(withArgs(HARD, { quiet: false }), { waitUntil: 'load' });
  await page.waitForFunction(
    (id) => window.__turbobookHydrated && window.__ended.includes(id),
    HARD,
  );
  await page.getByTestId('a11y-of-this-page').waitFor();
  const own = await counts();
  const frame = page.frames().find((frame) => frame.url().includes('/preview/'))!;
  /** A fact of a run, said as the story page says it (`Up`). */
  const say = (run: number, kind: string, value: object) =>
    frame.evaluate(
      ({ run, kind, value, storyId }) => {
        const { doc } = (window as Window & { __turbobookPage?: { doc: string } }).__turbobookPage!;
        window.parent.postMessage(
          {
            turbobook: 2,
            doc,
            run,
            storyId,
            type: 'report',
            kind,
            mode: 'fact',
            value,
          },
          '*',
        );
      },
      { run, kind, value, storyId: HARD },
    );
  await say(900, reports.render.kind, { phase: 'loading' });
  await expect(
    'a run that starts: the panel keeps what the last check found',
    async () => [
      await counts(),
      await panel().getByRole('button', { name: 'Highlight passes in the story' }).count(),
    ],
    [own, 0],
  );
  await expect(
    'and its highlight is off, since the story page has nothing of this run to draw from',
    () => panel().getByRole('button', { name: 'Highlight violations in the story' }).isDisabled(),
    true,
  );
  await say(900, reports.render.kind, {
    phase: 'failed',
    status: 'error',
    error: { message: 'made up' },
  });
  await expect(
    'the run is over without a check: none of the findings of the run before is left',
    async () => [await counts(), await page.getByTestId('a11y-of-this-page').count()],
    [
      [
        ['Violations', null, true],
        ['Passes', null, false],
        ['Inconclusive', null, false],
      ],
      0,
    ],
  );
  const unchecked = () => panel().getByText('This story was not checked').count();
  await expect(
    'a run that failed before its check is not taken for a preview file that leaves the addon out',
    unchecked,
    0,
  );
  await say(901, reports.render.kind, { phase: 'loading' });
  await say(901, reports.render.kind, { phase: 'played' });
  await expect(
    'a run that went to its end without a check says the preview file does not list the addon',
    unchecked,
    1,
  );
}

// ───────────── A server that knows nothing of a story's check ─────────────
// What dev has before a run was remembered, and any machine without Chrome. The story page of the
// tab says it once its check is over. What arrives may only be added: nothing on the page moves.
{
  await page.context().close();
  page = await open();
  await page.route('**/api/a11y/*.json', (route) => route.fulfill({ json: { result: null } }));
  await page.route(`**/api/story/${HARD}.json`, async (route) => {
    const { prepared, status, render, ...story }: Record<string, unknown> = await (
      await route.fetch()
    ).json();
    await route.fulfill({ json: { ...story, facts: {} } });
  });
  await go('example-button--primary');
  await page.evaluate(() => {
    window.__moved = [];
    const first = new Map<string, string>();
    const look = () => {
      // Every tab of the panel bar and of the three lists: where each was when it was first seen.
      for (const part of document.querySelectorAll(
        'a.turbobook-tab, [data-testid=a11y] [role=tab], [data-testid=a11y] [aria-label^=Highlight]',
      )) {
        const key =
          part.getAttribute('href')?.replace(/^.*\//, '') ??
          part.getAttribute('aria-label') ??
          part.firstChild!.textContent!;
        const { x, y, width } = part.getBoundingClientRect();
        const box = [x, y, width].map(Math.round).join();
        const before = first.getOrInsert(key, box);
        if (before !== box) window.__moved.push(`${key}: ${before} -> ${box}`);
      }
      requestAnimationFrame(look);
    };
    look();
  });
  await page.evaluate(() => (window.__ended.length = 0));
  await page.getByRole('treeitem', { name: 'Notice', exact: true }).click();
  await page.getByRole('treeitem', { name: 'Hard To Read', exact: true }).click();
  await page.waitForFunction((id) => window.__ended.includes(id), HARD);
  await expect(
    'nothing known of a story: the tab’s own check fills the panel and the tab',
    async () => [(await rules()).map(([id]) => id), (await counts())[0], await tabSays()],
    [['color-contrast'], ['Violations', '1', true], ['1', 'warning']],
  );
  await expect(
    'and nothing that was on the page moved for it: no tab, none of the three lists',
    () => page.evaluate(() => window.__moved),
    [],
  );
}

console.log(
  JSON.stringify(
    { base, browser: browserName, live, passed: passed.length, failed, problems },
    null,
    2,
  ),
);
await browser.close();
process.exit(failed.length + problems.length > 0 ? 1 : 0);
