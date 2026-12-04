// The sidebar's statuses: the mark of a story and of what is below a component and a group, in the
// first HTML and alive; when a mark shows; the filter by status, in the URL and rendered by the
// server; the menu of a story; and that nothing moves when statuses arrive later.
// Usage: node tools/statuses-check.mjs [base] [--static] [--browser chrome|webkit]      base: http://localhost:6700/__turbobook (dev) or http://localhost:6701 (static)
// Prints JSON. `failed` and `problems` should be empty.
import { chromium, webkit } from 'playwright-core';

import { filterRows, isLeaf, isOpenIn, leadingTo, rowStatuses, visibleRows } from '../packages/turbobook/src/shared/tree.ts';

const args = process.argv.slice(2);
const base = args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6700/__turbobook';
const live = !args.includes('--static');
const browserName = args.includes('--browser') ? args[args.indexOf('--browser') + 1] : 'chrome';
const browser = await (browserName === 'webkit' ? webkit.launch() : chromium.launch({ channel: 'chrome' }));
const problems = [];
const passed = [];
const failed = [];

/** While a page is loaded with its scripts held back, what fails to load is meant to. */
let blocked = false;
/** What a menu asked Vite to open in the editor. Nothing is opened: the request is answered here. */
const opened = [];
async function open() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  // Some stories fail on purpose, and a story page says so in its console.
  const meant = /\.stories|expect\(|Failed to load resource|This story throws|The above error occurred|Expected the button to say|Unable to find/;
  page.on('pageerror', (error) => meant.test(error.message) || problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => message.type() === 'error' && !blocked && !meant.test(message.text()) && problems.push(`console: ${message.text().slice(0, 300)}`));
  await page.addInitScript(() => {
    if (window.top !== window) return;
    window.__ended = [];
    addEventListener('message', ({ data }) => data?.turbobook === 2 && data.kind === 'core/render' && /played|failed/.test(data.value?.phase) && window.__ended.push(data.storyId));
    window.__shifts = [];
    try {
      new PerformanceObserver((list) => window.__shifts.push(...list.getEntries().filter((entry) => !entry.hadRecentInput).map((entry) => entry.value))).observe({ type: 'layout-shift', buffered: true });
    } catch {
      // Only Chromium reports layout shifts. The boxes of the rows are compared in every browser.
    }
  });
  await page.route('**/__open-in-editor**', (route) => (opened.push(decodeURIComponent(new URL(route.request().url()).search)), route.fulfill({ status: 200, body: '' })));
  return page;
}
let page = await open();
process.on('uncaughtException', async (error) => {
  problems.push(`stopped after "${passed.at(-1)}": ${error.message.split('\n').slice(0, 3).join(' ')}`);
  console.log(JSON.stringify({ base, browser: browserName, live, passed: passed.length, failed, problems }, null, 2));
  await browser.close();
  process.exit(1);
});

async function expect(name, read, expected) {
  const deadline = Date.now() + 6000;
  let actual;
  do {
    actual = await Promise.resolve().then(read).catch((error) => `threw: ${error.message.split('\n')[0]}`);
    if (JSON.stringify(actual) === JSON.stringify(expected)) return void passed.push(name);
    await new Promise((resolve) => setTimeout(resolve, 50));
  } while (Date.now() < deadline);
  failed.push({ name, expected, actual });
}

const json = async (address) => (await fetch(`${base}/api/${address}.json`)).json();
/** Every row of the project, and the status of every story that has one, as the server says them. */
const all = await json('sidebar');
const statuses = await json('statuses');
const LOUD = ['error', 'warning'];
const NOTHING = { tags: [], statuses: [] };
/** What the tree should show: every row on screen with the status of its mark, for a page, a filter and what was opened by hand. */
const shown = (current, filter = NOTHING, opened = {}, known = statuses) => {
  const rows = filterRows(all, filter, known);
  const marks = rowStatuses(rows, known);
  return visibleRows(rows, isOpenIn({ ...leadingTo(rows, current), ...opened })).map((row) => [row[1], isLeaf(row) || LOUD.includes(marks[row[0]]) ? (marks[row[0]] ?? null) : null]);
};
/** What the tree shows: every row with the status of its mark. */
const tree = (target = page) => target.locator('.turbobook-row').evaluateAll((rows) => rows.map((row) => [row.firstChild.textContent, row.querySelector('.turbobook-mark')?.dataset.status ?? null]));
/** Where every row is, and where its name is cut off. */
const boxes = (target = page) => target.locator('.turbobook-row').evaluateAll((rows) => rows.map((row) => [row.firstChild.textContent, ...Object.values(row.getBoundingClientRect().toJSON()).slice(0, 4).map(Math.round), getComputedStyle(row).paddingRight]));
const row = (name) => page.getByRole('treeitem', { name, exact: true });
const mark = (name) => row(name).locator('.turbobook-mark');
const shows = (name) => mark(name).evaluate((element) => getComputedStyle(element).opacity === '1');
const at = (storyId, query = '') => `${base}/story/${storyId}/controls${query}`;
const go = async (storyId, query) => {
  await page.goto(at(storyId, query), { waitUntil: 'load' });
  await page.waitForFunction((id) => window.__turbobookHydrated && window.__ended.includes(id), storyId);
};
const scripts = /\.m?js(\?|$)|\/@m\/|\/@id\/|\/@fs\/|\.tsx?(\?|$)/;
/** Loads a page as the server sent it: no script of it ever runs. */
const withoutScripts = async (load) => {
  blocked = true;
  await page.route(scripts, (route) => route.abort());
  await load();
  await page.unroute(scripts);
  blocked = false;
};

// The stories this is checked on: one with a warning, in a component that also has an error and passed stories.
const WARNS = 'fixture-notice--hard-to-read';
const FAILS = 'fixture-notice--hard-to-read-is-an-error';
await expect('the server has run the stories this check is about', () => [statuses[WARNS], statuses[FAILS], statuses['fixture-notice--default']], ['warning', 'error', 'success']);

// ───────────── The first HTML, and the same page alive ─────────────
{
  let first;
  await withoutScripts(async () => {
    await page.goto(at(WARNS), { waitUntil: 'load' });
    first = { tree: await tree(), boxes: await boxes() };
  });
  await expect('the first HTML has the mark of every row it shows: a story its own, a component and a group the worst below', () => first.tree, shown(WARNS));
  await expect('a branch above a story with an error says so, and a section says nothing', () => [first.tree.find(([name]) => name === 'Notice'), first.tree.find(([name]) => name === 'Fixture')], [['Notice', 'error'], ['Fixture', null]]);
  const html = await (await fetch(at(WARNS))).text();
  // A story in a branch that is closed on this page.
  const closed = all.find((entry) => entry[2] === 's' && !shown(WARNS).some(([name]) => name === entry[1]) && statuses[entry[0]]);
  await expect('the page does not carry the status of a story it does not show', () => html.includes(`"${closed[0]}"`), false);
  await expect('and tells the browser to fetch every status next to its scripts', () => /<link rel="preload" as="fetch"[^>]*api\/statuses\.json/.test(html), true);
  await go(WARNS);
  await expect('alive, the tree says the same', tree, first.tree);
  await expect('and no row moved', boxes, first.boxes);
  await expect('the browser saw no layout shift', () => page.evaluate(() => window.__shifts), []);
  await expect('hydration found nothing to repair', () => page.evaluate(() => window.__turbobookRecoverable), []);
}

// ───────────── When a mark shows ─────────────
await page.mouse.move(700, 500);
await expect('an error and a warning show at all times; a story that passed and one nothing is known of are quiet', async () => [await shows('Hard To Read Is An Error'), await shows('Hard To Read'), await shows('Notice'), await shows('Default'), await shows('Not Checked')], [true, true, true, false, false]);
await row('Default').hover();
await expect('with the pointer on its row, a story that passed shows its check', () => shows('Default'), true);
await expect('a row says its status to a screen reader', async () => [await row('Hard To Read Is An Error').getAttribute('aria-description'), await row('Default').getAttribute('aria-description'), await row('Notice').getAttribute('aria-description')], ['Status: error', 'Status: success', 'Worst status below: error']);

// ───────────── The menu of a story ─────────────
const menu = () => page.getByTestId('story-menu');
const items = () => menu().getByRole('menuitem').evaluateAll((items) => items.map((item) => [[...item.childNodes].find((node) => node.nodeType === 3).textContent, item.querySelector('.turbobook-fact')?.textContent ?? null, item.querySelector('.turbobook-fact')?.dataset.status ?? null]));
{
  const story = await json(`story/${FAILS}`);
  const tabs = await page.locator('a.turbobook-tab').evaluateAll((tabs) => tabs.map((tab) => [tab.firstChild.textContent, tab.getAttribute('href').split('/').at(-1).split('?')[0]]));
  const facts = { 'Interactions': story.facts['core/test'], 'Accessibility': story.facts['a11y/result'] };
  await row('Hard To Read Is An Error').hover();
  await mark('Hard To Read Is An Error').click();
  await menu().waitFor();
  await expect('a press on a story’s mark opens its menu, and does not open the story', () => new URL(page.url()).pathname.includes(WARNS), true);
  await expect('the menu says what the last run found, a line per panel that shows it', async () => (await items()).filter(([name]) => name in facts), Object.entries(facts).map(([name, fact]) => [name, String(fact.count), fact.status]));
  await expect(live ? 'with a dev server it also opens the story’s file' : 'a static build has no editor to open', async () => (await items()).some(([name]) => name === 'Open in editor'), live);
  await menu().getByRole('menuitem', { name: /Accessibility/ }).click();
  const panel = tabs.find(([name]) => name === 'Accessibility')[1];
  await expect('a line leads to the panel that shows it', () => new URL(page.url()).pathname.endsWith(`/story/${FAILS}/${panel}`), true);
  await expect('and the menu is gone', () => menu().count(), 0);
  await page.waitForFunction((id) => window.__ended.includes(id), FAILS);

  // From the keyboard: the shortcut opens the menu of the row that has the focus.
  await row('Hard To Read').focus();
  await page.keyboard.press(browserName === 'webkit' || process.platform === 'darwin' ? 'Meta+Shift+U' : 'Control+Shift+U');
  await menu().waitFor();
  await expect('the shortcut opens the menu of the row that has the focus', async () => (await items()).find(([name]) => name === 'Accessibility'), ['Accessibility', '1', 'warning']);
  if (live) {
    await menu().getByRole('menuitem', { name: 'Open in editor' }).click();
    await expect('"Open in editor" asks the dev server for the story’s file', () => opened.at(-1)?.includes('Notice.stories.tsx'), true);
  } else await page.keyboard.press('Escape');
  await expect('the menu closes', () => menu().count(), 0);
}

// ───────────── The filter by status ─────────────
{
  const both = { tags: [], statuses: ['error', 'warning'] };
  const count = (status) => all.filter(([id]) => statuses[id] === status).length;
  await page.getByRole('button', { name: 'Tag filters' }).click();
  const counted = (name) => page.getByRole('menuitemcheckbox', { name }).evaluate((item) => item.lastElementChild.textContent);
  await expect('the filter counts the stories with an error and with a warning', async () => [await counted(/Errors/), await counted(/Warnings/)], [String(count('error')), String(count('warning'))]);
  await page.getByRole('menuitemcheckbox', { name: /Errors/ }).click();
  await page.getByRole('menuitemcheckbox', { name: /Warnings/ }).click();
  await page.waitForURL(/status=error(%2C|,)warning/);
  await page.keyboard.press('Escape');
  await expect('the tree is narrowed to the stories with an error or a warning, and the branches that lead to them', tree, shown(FAILS, both));
  await expect('no story that passed is left', async () => (await tree()).filter(([, status]) => status !== 'error' && status !== 'warning').map(([name]) => name).filter((name) => !all.some((entry) => entry[1] === name && entry[2] === 'r')), []);
  await expect('the filter’s button says that something is filtered', () => page.getByRole('button', { name: 'Tag filters' }).getAttribute('data-active'), 'true');
  // A link keeps the filter, and the server renders the filtered tree.
  await row('Hard To Read').click();
  await page.waitForURL((url) => url.pathname.includes(WARNS) && url.search.includes('status='));
  await withoutScripts(async () => {
    await page.reload({ waitUntil: 'load' });
    if (live) await expect('the server renders the narrowed tree', tree, shown(WARNS, both));
    // A file server cannot read a query: a static build paints the whole tree first, as for the tag filter.
    else await expect('a static build paints the whole tree first: a file server cannot read a query', tree, shown(WARNS));
  });

  // A tag and a status: a page has to have both. Nothing has both here.
  const tag = [...new Set(all.flatMap((entry) => entry[4] ?? []))].find((tag) => filterRows(all, { tags: [tag], statuses: ['warning'] }, statuses).length === 0);
  await go(WARNS, `?status=warning&tags=${tag}`);
  await expect('a filter that leaves nothing says so', () => page.getByTestId('sidebar-empty').innerText(), 'The filter leaves no page. Show everything');
  await page.getByTestId('sidebar-empty').getByRole('link').click();
  await page.waitForURL((url) => !url.search.includes('status') && !url.search.includes('tags'));
  await expect('and "Show everything" brings the tree back', tree, shown(WARNS));
}

// ───────────── Statuses that arrive after the first paint ─────────────
// A server that has run nothing yet, or a machine without Chrome: the tree has no mark, and gets
// them when the runs are in. Nothing that is on the page may move for it.
{
  await page.context().close();
  page = await open();
  let known = false;
  await page.route('**/api/statuses.json', (route) => (known ? route.continue() : route.fulfill({ json: {} })));
  const QUIET = 'fixture-notice--not-checked';
  await go(QUIET);
  await expect('nothing known of any story, also not of the one that is open: the sidebar says what the server knows', async () => (await tree()).filter(([, status]) => status), []);
  const before = await boxes();
  await page.evaluate(() => (window.__shifts.length = 0));
  known = true;
  await page.evaluate(() => window.__turbobookQueries.invalidateQueries({ queryKey: ['statuses'] }));
  await expect('the statuses arrive: every row gets its mark', tree, shown(QUIET));
  await expect('and no row moved, and no name is cut off at another place', boxes, before);
  await expect('the browser saw no layout shift', () => page.evaluate(() => window.__shifts), []);
}

console.log(JSON.stringify({ base, browser: browserName, live, passed: passed.length, failed, problems }, null, 2));
await browser.close();
process.exit(failed.length + problems.length > 0 ? 1 : 0);
