// The sidebar's statuses: the mark of a story and of what is below a component and a group, in the
// first HTML and alive; when a mark shows; the filter by status, in the URL and rendered by the
// server; the menu of a story; the test widget's counts and lines; and that nothing moves when
// statuses arrive later. A status is what a test found: a story tagged `!test` has none.
// Usage: node tools/statuses-check.ts [base] [--static] [--browser chrome|webkit]      base: http://localhost:6700/__turbobook (dev) or http://localhost:6701 (static)
// Prints JSON. `failed` and `problems` should be empty.
import { chromium, webkit } from 'playwright-core';

import { a11yResult } from '../packages/addon-a11y/src/report.ts';
import {
  reports,
  type FactFields,
  type Status,
  type Statuses,
  type TestRun,
} from '../packages/turbobook/src/shared/contracts.ts';
import {
  filterRows,
  isLeaf,
  isOpenIn,
  leadingTo,
  LOUD,
  rowStatuses,
  visibleRows,
  type Filter,
  type Open,
  type Row,
} from '../packages/turbobook/src/shared/tree.ts';
import { FAILING_TEST, FAILING_TEST_SAYS, writeAFailingTest } from './failing-test.ts';
import type { CoreFact, Heard } from './heard.ts';
import { projectFile } from './project.ts';

const args = process.argv.slice(2);
const base = args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6700/__turbobook';
const live = !args.includes('--static');
const browserName = args.includes('--browser') ? args[args.indexOf('--browser') + 1] : 'chrome';

/** A layout shift, as Chrome reports it. Not in TypeScript's own types of the DOM. */
type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean };
/** What this script keeps on the manager's page: the stories whose run is over, and the layout shifts. */
declare const window: Window & typeof globalThis & { __ended: string[]; __shifts: number[] };

const browser = await (browserName === 'webkit'
  ? webkit.launch()
  : chromium.launch({ channel: 'chrome' }));
const problems: string[] = [];
const passed: string[] = [];
const failed: object[] = [];

/** While a page is loaded with its scripts held back, what fails to load is meant to. */
let blocked = false;
/** What a menu asked Vite to open in the editor. Nothing is opened: the request is answered here. */
const opened: string[] = [];
async function open() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  // Some stories fail on purpose, and a story page says so in its console.
  const meant =
    /\.stories|expect\(|Failed to load resource|This story throws|The above error occurred|Expected the button to say|Unable to find/;
  page.on(
    'pageerror',
    (error) =>
      meant.test(error.message) ||
      error.message.includes(FAILING_TEST_SAYS) ||
      problems.push(`pageerror: ${error.message}`),
  );
  page.on(
    'console',
    (message) =>
      message.type() === 'error' &&
      !blocked &&
      !meant.test(message.text()) &&
      !message.text().includes(FAILING_TEST_SAYS) &&
      problems.push(`console: ${message.text().slice(0, 300)}`),
  );
  await page.addInitScript((render) => {
    if (window.top !== window) return;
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
      // Only Chromium reports layout shifts. The boxes of the rows are compared in every browser.
    }
  }, reports.render.kind);
  await page.route(
    '**/__open-in-editor**',
    (route) => (
      opened.push(decodeURIComponent(new URL(route.request().url()).search)),
      route.fulfill({ status: 200, body: '' })
    ),
  );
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

const json = async <Answer>(address: string): Promise<Answer> =>
  (await fetch(`${base}/api/${address}.json`)).json();
// A test that fails, followed from its run to the mark, the counts and the line. In dev only: a
// static build has none (it would not build), and its red marks are what the sidebar's stories draw.
if (live) await writeAFailingTest(base);
/** Every row of the project, and the status of every story that has one, as the server says them. */
const all = await json<Row[]>('sidebar');
/** A story that fails on purpose, and so says it is no test: it has facts, and no status. */
const ON_PURPOSE = 'fixture-notice--hard-to-read-is-an-error';
// A status is of a run, and in dev nothing runs until someone asks. So this asks for a run of every
// story, as the test widget does, and then of the one story tagged `!test` it is about, which a run
// of every test leaves out.
if (live) {
  for (const storyIds of [undefined, [ON_PURPOSE]]) {
    await fetch(`${base}/api/tests/run.json`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ storyIds }),
    });
    while ((await json<TestRun>('tests')).running)
      await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
const statuses = await json<Statuses>('statuses');
const NOTHING: Filter = { tags: [], statuses: [] };
/** A row as the tree shows it: its name and the status of its mark. */
type Marked = [name: string | null, status: string | null];
/** What the tree should show: every row on screen with the status of its mark, for a page, a filter and what was opened by hand. */
const shown = (current: string, filter = NOTHING, opened: Open = {}, known = statuses) => {
  const rows = filterRows(all, filter, known);
  const marks = rowStatuses(rows, known);
  return visibleRows(rows, isOpenIn({ ...leadingTo(rows, current), ...opened })).map(
    (row): Marked => [
      row[1],
      isLeaf(row) || LOUD.includes(marks[row[0]]) ? (marks[row[0]] ?? null) : null,
    ],
  );
};
/** What the tree shows: every row with the status of its mark. */
const tree = (target = page) =>
  target
    .locator('.turbobook-row')
    .evaluateAll((rows) =>
      rows.map((row): Marked => [
        row.firstChild!.textContent,
        row.querySelector<HTMLElement>('.turbobook-mark')?.dataset.status ?? null,
      ]),
    );
/** Where every row is, and where its name is cut off. */
const boxes = (target = page) =>
  target
    .locator('.turbobook-row')
    .evaluateAll((rows) =>
      rows.map((row) => [
        row.firstChild!.textContent,
        ...Object.values<number>(row.getBoundingClientRect().toJSON()).slice(0, 4).map(Math.round),
        getComputedStyle(row).paddingRight,
      ]),
    );
const row = (name: string) => page.getByRole('treeitem', { name, exact: true });
const mark = (name: string) => row(name).locator('.turbobook-mark');
const shows = (name: string) =>
  mark(name).evaluate((element) => getComputedStyle(element).opacity === '1');
const at = (storyId: string, query = '') => `${base}/story/${storyId}${query}`;
const go = async (storyId: string, query?: string) => {
  await page.goto(at(storyId, query), { waitUntil: 'load' });
  await page.waitForFunction(
    (id) => window.__turbobookHydrated && window.__ended.includes(id),
    storyId,
  );
};
const scripts = /\.m?js(\?|$)|\/@m\/|\/@id\/|\/@fs\/|\.tsx?(\?|$)/;
/** Loads a page as the server sent it: no script of it ever runs. */
const withoutScripts = async <Seen>(load: () => Promise<Seen>) => {
  blocked = true;
  await page.route(scripts, (route) => route.abort());
  const seen = await load();
  await page.unroute(scripts);
  blocked = false;
  return seen;
};

// The stories this is checked on: one with a warning, in a component that also has passed stories
// and one that is no test.
const WARNS = 'fixture-notice--hard-to-read';
await expect(
  'the server has run the stories this check is about',
  () => [statuses[WARNS], statuses['fixture-notice--default'], statuses[FAILING_TEST] ?? null],
  ['warning', 'success', live ? 'error' : null],
);
await expect(
  'a story that is no test has no status, also when its run failed',
  async () => [
    statuses[ON_PURPOSE] ?? null,
    (await json<{ status?: Status }>(`story/${ON_PURPOSE}`)).status ?? null,
  ],
  [null, null],
);

// ───────────── The first HTML, and the same page alive ─────────────
{
  const first = await withoutScripts(async () => {
    await page.goto(at(WARNS), { waitUntil: 'load' });
    return { tree: await tree(), boxes: await boxes() };
  });
  await expect(
    'the first HTML has the mark of every row it shows: a story its own, a component and a group the worst below',
    () => first.tree,
    shown(WARNS),
  );
  await expect(
    'a branch says the worst below it, and a section says nothing',
    () => [
      first.tree.find(([name]) => name === 'Notice'),
      live ? first.tree.find(([name]) => name === 'Fails Its Test') : null,
      first.tree.find(([name]) => name === 'Fixture'),
    ],
    [['Notice', 'warning'], live ? ['Fails Its Test', 'error'] : null, ['Fixture', null]],
  );
  const html = await (await fetch(at(WARNS))).text();
  // A story in a branch that is closed on this page.
  const closed = all.find(
    (entry) =>
      entry[2] === 's' && !shown(WARNS).some(([name]) => name === entry[1]) && statuses[entry[0]],
  )!;
  // A static build's statuses do not change, so its page leaves them to the browser. A dev
  // server's can, between the page and a request: its page carries what it was drawn from.
  await expect(
    live
      ? 'a page of the dev server carries every status, also of a story it does not show'
      : 'the page does not carry the status of a story it does not show',
    () => html.includes(`"${closed[0]}"`),
    live,
  );
  await expect(
    live
      ? 'and so does not tell the browser to fetch them'
      : 'and tells the browser to fetch every status next to its scripts',
    () => /<link rel="preload" as="fetch"[^>]*api\/statuses\.json/.test(html),
    !live,
  );
  await go(WARNS);
  await expect('alive, the tree says the same', tree, first.tree);
  await expect('and no row moved', boxes, first.boxes);
  await expect('the browser saw no layout shift', () => page.evaluate(() => window.__shifts), []);
  await expect(
    'hydration found nothing to repair',
    () => page.evaluate(() => window.__turbobookRecoverable),
    [],
  );
}

// ───────────── When a mark shows ─────────────
await page.mouse.move(700, 500);
await expect(
  'an error and a warning show at all times; a story that passed and one that is no test are quiet',
  async () => [
    live && (await shows('Fails Its Test')),
    await shows('Hard To Read'),
    await shows('Notice'),
    await shows('Default'),
    await shows('Not Checked'),
    await shows('Hard To Read Is An Error'),
  ],
  [live, true, true, false, false, false],
);
await row('Default').hover();
await expect(
  'with the pointer on its row, a story that passed shows its check',
  () => shows('Default'),
  true,
);
await expect(
  'a row says its status to a screen reader',
  async () => [
    await row('Hard To Read').getAttribute('aria-description'),
    await row('Default').getAttribute('aria-description'),
    await row('Notice').getAttribute('aria-description'),
    await row('Hard To Read Is An Error').getAttribute('aria-description'),
  ],
  ['Status: warning', 'Status: success', 'Worst status below: warning', null],
);

// ───────────── The menu of a story ─────────────
const menu = () => page.getByTestId('story-menu');
/** A line of the menu: what it says, the count at its end, and the status of that. */
type Line = [name: string, count: string | null, status: string | null];
const items = () =>
  menu()
    .getByRole('menuitem')
    .evaluateAll((items) =>
      items.map((item): Line => [
        [...item.childNodes].find((node) => node.nodeType === 3)!.textContent!,
        item.querySelector('.turbobook-fact')?.textContent ?? null,
        item.querySelector<HTMLElement>('.turbobook-fact')?.dataset.status ?? null,
      ]),
    );
{
  // Of the story's answer, what a tab and this menu read: the count and the status of every fact that has them.
  const story = await json<{ facts: Record<string, FactFields> }>(`story/${ON_PURPOSE}`);
  const tabs = await page.locator('a.turbobook-tab').evaluateAll((tabs) =>
    // The name of a panel is in the query of its tab's link, and the first panel's is left out.
    tabs.map((tab) => [
      tab.firstChild!.textContent,
      new URL((tab as HTMLAnchorElement).href).searchParams.get('panel'),
    ]),
  );
  const facts: Record<string, FactFields> = {
    Interactions: story.facts[reports.test.kind],
    Accessibility: story.facts[a11yResult.kind],
  };
  await row('Hard To Read Is An Error').hover();
  await mark('Hard To Read Is An Error').click();
  await menu().waitFor();
  await expect(
    'a press on a story’s mark opens its menu, and does not open the story',
    () => new URL(page.url()).pathname.includes(WARNS),
    true,
  );
  await expect(
    'the menu says what the last run found, a line per panel that shows it, also of a story that is no test',
    async () => (await items()).filter(([name]) => name in facts),
    Object.entries(facts).map(([name, fact]) => [name, String(fact.count), fact.status]),
  );
  await expect(
    live
      ? 'with a dev server it also opens the story’s file'
      : 'a static build has no editor to open',
    async () => (await items()).some(([name]) => name === 'Open in editor'),
    live,
  );
  await menu()
    .getByRole('menuitem', { name: /Accessibility/ })
    .click();
  const panel = tabs.find(([name]) => name === 'Accessibility')![1];
  await expect(
    'a line leads to the panel that shows it',
    () => {
      const url = new URL(page.url());
      return (
        url.pathname.endsWith(`/story/${ON_PURPOSE}`) && url.searchParams.get('panel') === panel
      );
    },
    true,
  );
  await expect('and the menu is gone', () => menu().count(), 0);
  await page.waitForFunction((id) => window.__ended.includes(id), ON_PURPOSE);

  // From the keyboard: the shortcut opens the menu of the row that has the focus.
  await row('Hard To Read').focus();
  await page.keyboard.press(
    browserName === 'webkit' || process.platform === 'darwin' ? 'Meta+Shift+U' : 'Control+Shift+U',
  );
  await menu().waitFor();
  await expect(
    'the shortcut opens the menu of the row that has the focus',
    async () => (await items()).find(([name]) => name === 'Accessibility'),
    ['Accessibility', '1', 'warning'],
  );
  if (live) {
    await menu().getByRole('menuitem', { name: 'Open in editor' }).click();
    await expect(
      '"Open in editor" asks the dev server for the story’s file',
      () => opened.at(-1)?.includes(projectFile('src/stories/Notice.stories')),
      true,
    );
  } else await page.keyboard.press('Escape');
  await expect('the menu closes', () => menu().count(), 0);
  await expect(
    'and the focus is back on the row it was opened from',
    () => page.evaluate(() => document.activeElement?.firstChild?.textContent),
    'Hard To Read',
  );

  // A menu that was asked for first and answered last opens nothing: the one asked for last is the menu.
  const SLOW = 'fixture-notice--cannot-be-decided';
  await page.route(`**/api/story/${SLOW}.json`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  const says = () => menu().getAttribute('aria-label');
  await row('Cannot Be Decided').hover();
  await mark('Cannot Be Decided').click();
  await row('Hard To Read Is An Error').hover();
  await mark('Hard To Read Is An Error').click();
  await expect(
    'the menu of the story asked for last opens',
    says,
    'Hard To Read Is An Error: what its last run found',
  );
  await new Promise((resolve) => setTimeout(resolve, 1200));
  await expect(
    'and stays that story’s when the answer for the one before comes late',
    says,
    'Hard To Read Is An Error: what its last run found',
  );
  await page.keyboard.press('Escape');
  await page.unroute(`**/api/story/${SLOW}.json`);
}

// ───────────── The filter by status ─────────────
{
  const both: Filter = { tags: [], statuses: ['error', 'warning'] };
  const count = (status: Status) => all.filter(([id]) => statuses[id] === status).length;
  await page.getByRole('button', { name: 'Tag filters' }).click();
  const counted = (name: RegExp) =>
    page
      .getByRole('menuitemcheckbox', { name })
      .evaluate((item) => item.lastElementChild!.textContent);
  await expect(
    'the filter counts the stories with an error and with a warning',
    async () => [await counted(/Errors/), await counted(/Warnings/)],
    [String(count('error')), String(count('warning'))],
  );
  await page.getByRole('menuitemcheckbox', { name: /Errors/ }).click();
  await page.getByRole('menuitemcheckbox', { name: /Warnings/ }).click();
  await page.waitForURL(/status=error(%2C|,)warning/);
  await page.keyboard.press('Escape');
  await expect(
    'the tree is narrowed to the stories with an error or a warning, and the branches that lead to them',
    tree,
    // What was open stays open: the page's own branch, also when the filter leaves the page out.
    shown(ON_PURPOSE, both, leadingTo(all, ON_PURPOSE)),
  );
  await expect(
    'no story that passed is left',
    async () =>
      (await tree())
        .filter(([, status]) => status !== 'error' && status !== 'warning')
        .map(([name]) => name)
        .filter((name) => !all.some((entry) => entry[1] === name && entry[2] === 'r')),
    [],
  );
  await expect(
    'the filter’s button says that something is filtered',
    () => page.getByRole('button', { name: 'Tag filters' }).getAttribute('data-active'),
    'true',
  );
  // A link keeps the filter, and the server renders the filtered tree.
  await row('Hard To Read').click();
  await page.waitForURL((url) => url.pathname.includes(WARNS) && url.search.includes('status='));
  await withoutScripts(async () => {
    await page.reload({ waitUntil: 'load' });
    if (live) await expect('the server renders the narrowed tree', tree, shown(WARNS, both));
    // A file server cannot read a query: a static build paints the whole tree first, as for the tag filter.
    else
      await expect(
        'a static build paints the whole tree first: a file server cannot read a query',
        tree,
        shown(WARNS),
      );
  });

  // A tag and a status: a page has to have both. Nothing has both here.
  const tag = [...new Set(all.flatMap((entry) => entry[4] ?? []))].find(
    (tag) => filterRows(all, { tags: [tag], statuses: ['warning'] }, statuses).length === 0,
  );
  await go(WARNS, `?status=warning&tags=${tag}`);
  await expect(
    'a filter that leaves nothing says so',
    () => page.getByTestId('sidebar-empty').innerText(),
    'The filter leaves no page. Show everything',
  );
  await page.getByTestId('sidebar-empty').getByRole('link').click();
  await page.waitForURL((url) => !url.search.includes('status') && !url.search.includes('tags'));
  await expect('and "Show everything" brings the tree back', tree, shown(WARNS));
}

// ───────────── The test widget: its counts and its lines ─────────────
// What the widget counts is what the sidebar marks, and its line for a panel says the same.
{
  await go(WARNS);
  const marked = (status: Status) => all.filter(([id]) => statuses[id] === status).length;
  const counted = async (status: Status) => {
    const count = page.getByTestId(`tests-${status}s`);
    return (await count.count()) > 0 ? count.innerText() : '0';
  };
  await expect(
    'the widget counts the stories with an error and with a warning, as the sidebar marks them',
    async () => [await counted('error'), await counted('warning')],
    [String(marked('error')), String(marked('warning'))],
  );
  await expect(
    live
      ? 'one story has an error: the test that fails, and none of the stories that are no test'
      : 'a static build has no story with an error: one would have failed the build',
    () => marked('error'),
    live ? 1 : 0,
  );
  await page.getByRole('button', { name: 'Expand testing module' }).click();
  const line = page.getByTestId('tests-found-interactions');
  await expect(
    'the Interactions line says the same: how many, and the worst',
    async () => [
      await line.innerText(),
      await line.locator('[data-status]').getAttribute('data-status'),
    ],
    live ? ['1', 'error'] : ['', 'success'],
  );
}

// ───────────── Statuses that arrive after the first paint ─────────────
// A server that has run nothing yet, or a machine without Chrome: the tree has no mark, and gets
// them when the runs are in. Nothing that is on the page may move for it. A page comes to life from
// the statuses it was drawn from, so the server knowing nothing is played after that: the statuses
// are taken away, and then come back.
{
  await page.context().close();
  page = await open();
  let known = true;
  await page.route('**/api/statuses.json', (route) =>
    known ? route.continue() : route.fulfill({ json: {} }),
  );
  const asked: string[] = [];
  page.on('request', (request) => {
    const list = /\/api\/(sidebar|statuses)\.json$/.exec(new URL(request.url()).pathname)?.[1];
    if (list) asked.push(list);
  });
  const QUIET = 'fixture-notice--not-checked';
  await go(QUIET);
  await expect(
    live
      ? 'a page of the dev server carries every row and every status, which can change under it: it asks for neither'
      : 'a page of a static build carries neither list, and asks for each once: its preload is the request',
    async () => [...asked].sort(),
    live ? [] : ['sidebar', 'statuses'],
  );
  known = false;
  await page.evaluate(() =>
    window.__turbobookQueries.invalidateQueries({ queryKey: ['statuses'] }),
  );
  await expect(
    'nothing known of any story, also not of the one that is open: the sidebar says what the browser was told',
    async () => (await tree()).filter(([, status]) => status),
    [],
  );
  const before = await boxes();
  await page.evaluate(() => (window.__shifts.length = 0));
  known = true;
  await page.evaluate(() =>
    window.__turbobookQueries.invalidateQueries({ queryKey: ['statuses'] }),
  );
  await expect('the statuses arrive: every row gets its mark', tree, shown(QUIET));
  await expect('and no row moved, and no name is cut off at another place', boxes, before);
  await expect('the browser saw no layout shift', () => page.evaluate(() => window.__shifts), []);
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
