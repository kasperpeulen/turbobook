// The sidebar, checked in a browser: the first paint, the tree as a screen reader gets it, its keys,
// shortcuts (also from inside the story), search, the tag filter and the settings pages.
//
// What the tree should show is worked out from the story index (`_data/root.json`) with the rules
// of `shared/tree.ts`, which have their own tests. Nothing here writes the rows out by hand, so a
// story more or less in `host/` changes nothing.
//
// Usage: node tools/sidebar-checks.mjs [origin] [--browser chromium|webkit|firefox] [--shots <dir>]
// `chromium` is system Chrome. The other two are Playwright's: `pnpm exec playwright-core install webkit firefox`.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import * as playwright from 'playwright-core';

import { ALL, countTags, DOCS_TAG, filterByTags, isLeaf, isOpenIn, leadingTo, neighbour, visibleRows } from '../packages/sb/src/shared/tree.ts';

const option = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const origin = process.argv[2]?.startsWith('http') ? process.argv[2] : 'http://localhost:6700/__storybook';
const engine = option('--browser') ?? 'chromium';
const shots = option('--shots');
if (shots) mkdirSync(shots, { recursive: true });
const browser = await playwright[engine].launch(engine === 'chromium' ? { channel: 'chrome' } : {});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: shots ? 2 : 1 });
const page = await context.newPage();
const problems = [];
const watch = (page) => {
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
};
watch(page);
const out = { browser: `${engine} ${browser.version()}` };
/** Waits until `read()` gives `expected`. What happens after a key or a click is never there at once. */
const expect = async (name, read, expected) => {
  let actual;
  for (const end = Date.now() + 5000; Date.now() < end; await page.waitForTimeout(50)) {
    actual = await read();
    if (JSON.stringify(actual) === JSON.stringify(expected)) return actual;
  }
  problems.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  return actual;
};
const shot = async (name, clip = { x: 0, y: 0, width: 620, height: 520 }) => shots && (await page.screenshot({ path: path.join(shots, `${name}.png`), clip }));
const sidebar = page.getByTestId('sidebar');
const tree = page.getByRole('tree', { name: 'Stories' });
const search = page.getByRole('combobox', { name: 'Find components' });
const searchHasFocus = () => search.evaluate((el) => el === document.activeElement);
const frame = () => page.frameLocator('[data-testid="canvas"] iframe:not([data-loading])');
/** Where the page is, from the manager's root on: `/story/<id>/<panel>`. */
const pathname = () => new URL(page.url()).pathname.slice(new URL(origin).pathname.replace(/\/$/, '').length);
const currentId = () => pathname().split('/')[2];
const ready = (page) => page.waitForFunction(() => window.__sbRouter?.state.initialized);
const open = async (url) => {
  await page.goto(`${origin}${url}`);
  await ready(page);
};

/** Every row of the project: [id, name, type, depth, tags]. */
const { rows: all } = await (await fetch(`${origin}/_data/root.json`)).json();
const named = (id) => all.find((row) => row[0] === id);
/** A row as a screen reader gets it: its name, its level, and open or closed (a branch) or selected or not (a page). */
const said = (row, isOpen, current) => [row[1], row[3] + 1, isLeaf(row) ? (row[0] === current ? 'selected' : '') : isOpen(row) ? 'open' : 'closed'];
const treeSays = () =>
  tree.getByRole('treeitem').evaluateAll((items) =>
    items.map((item) => [item.textContent, Number(item.getAttribute('aria-level')), { true: 'open', false: 'closed' }[item.getAttribute('aria-expanded')] ?? (item.getAttribute('aria-selected') === 'true' ? 'selected' : '')]),
  );
/** The tree shows the rows that `opened` leaves of the project (or of what `tags` leave of it), and says so. */
const expectTree = (name, opened, { tags = [], current = currentId() } = {}) => {
  const rows = visibleRows(filterByTags(all, tags), isOpenIn(opened));
  return expect(name, treeSays, rows.map((row) => said(row, isOpenIn(opened), current)));
};
/** Which row has focus, as its place in the tree. */
const focused = () => page.evaluate(() => [...document.querySelectorAll('[role=tree] > *')].indexOf(document.activeElement));
const start = 'example-button--primary';

// The first paint of a deep URL: the selected row is in view before any of the manager's JavaScript
// runs, and nothing moves it afterwards. In a low window, so that the tree has to scroll to show it.
{
  const deepest = all.filter(isLeaf).reduce((a, b) => (b[3] > a[3] ? b : a));
  const url = `${origin}/story/${deepest[0]}/controls`;
  const low = { viewport: { width: 1440, height: 300 }, deviceScaleFactor: shots ? 2 : 1 };
  const place = () => {
    const tree = document.querySelector('[role=tree]');
    const row = tree.querySelector('[aria-selected=true]');
    const [outer, inner] = [tree.getBoundingClientRect(), row.getBoundingClientRect()];
    return { inView: outer.height > 0 && inner.top >= outer.top && inner.bottom <= outer.bottom, scrollTop: tree.scrollTop };
  };
  /** Where the tree is after every frame from the first, which is what was painted: one place, if nothing moved. */
  const record = () => {
    window.__painted = [];
    // A message that is sent while a frame is made arrives when that frame is done.
    const done = new MessageChannel();
    done.port1.onmessage = () => {
      const top = document.querySelector('[role=tree]')?.scrollTop;
      if (top !== undefined && top !== window.__painted.at(-1)) window.__painted.push(top);
    };
    const frame = () => {
      done.port2.postMessage(0);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };
  const read = async (page) => {
    await page.waitForTimeout(500);
    return { ...(await page.evaluate(place)), painted: await page.evaluate(() => window.__painted) };
  };
  out.firstPaint = { page: deepest[0] };

  // The manager's modules never arrive: this is the page as the server sent it.
  const bare = await browser.newContext(low);
  await bare.addInitScript(record);
  await bare.route('**/*', (route) => (route.request().resourceType() === 'script' ? route.abort() : route.continue()));
  const before = await bare.newPage();
  await before.goto(url);
  const asSent = (out.firstPaint.asSent = await read(before));
  if (shots) await before.screenshot({ path: path.join(shots, `first-paint-${engine}.png`), clip: { x: 0, y: 0, width: 300, height: 300 } });
  await expect('the selected row is in view in the page as the server sent it', () => asSent.inView, true);
  await expect('the tree had to scroll for it, or this proves nothing', () => asSent.scrollTop > 0, true);
  await expect('it was there in the first frame that was painted', () => asSent.painted, [asSent.scrollTop]);
  await bare.close();

  // With them: the tree is in that same place in every frame, until after hydration.
  const whole = await browser.newContext(low);
  await whole.addInitScript(record);
  const after = await whole.newPage();
  watch(after);
  await after.goto(url);
  await after.waitForFunction(() => window.__sbRouter?.state.initialized && !window.__sbRouter.state.loaderData.root.partial);
  const hydrated = (out.firstPaint.hydrated = await read(after));
  await expect('nothing moves the tree until after hydration', () => hydrated.painted, [asSent.scrollTop]);
  await expect('the selected row is still in view after hydration', () => hydrated.inView, true);

  // Every row is indented by its level, however deep.
  const indents = await after.getByRole('treeitem').evaluateAll((items) => items.map((item) => [Number(item.getAttribute('aria-level')), parseFloat(getComputedStyle(item).paddingLeft)]));
  out.firstPaint.deepestLevel = Math.max(...indents.map(([level]) => level));
  await expect('a row is indented 20 pixels per level', () => indents.filter(([level, indent]) => indent !== 8 + (level - 1) * 20), []);
  await whole.close();

  // A sidebar that is hidden when the page arrives has no tree to scroll. It is placed when it is shown.
  const hidden = await browser.newContext(low);
  await hidden.addInitScript(() => localStorage.setItem('sb:layout', JSON.stringify({ nav: 'hidden' })));
  const later = await hidden.newPage();
  watch(later);
  await later.goto(url);
  await ready(later);
  await later.locator('body').press('Alt+s');
  await expect('a sidebar that was hidden shows the selected row when it is shown', async () => (await later.evaluate(place)).inView, true);
  await hidden.close();
}

// The tree: what is open follows from the page, and a screen reader hears a tree.
await open(`/story/${start}/controls`);
await frame().getByRole('button', { name: 'Button' }).waitFor();
let opened = leadingTo(all, start);
out.tree = { said: await expectTree('a deep URL opens the way to its page', opened) };
await expect('one row is a stop for the Tab key, the selected one', () => tree.locator('[tabindex="0"]').evaluateAll((rows) => rows.map((row) => row.getAttribute('aria-selected'))), ['true']);
await shot('tree');
await tree.hover();
await tree.getByRole('treeitem', { expanded: false }).first().hover();
await page.waitForTimeout(250);
await shot('tree-hover');

// Its keys. The rows on screen, and where the selected one and the branch above it are among them.
const rows = visibleRows(all, isOpenIn(opened));
const at = rows.findIndex((row) => row[0] === start);
const above = rows.findLastIndex((row, index) => index < at && row[3] < rows[at][3]);
await tree.getByRole('treeitem', { selected: true }).focus();
await page.keyboard.press('ArrowDown');
await expect('arrow down moves focus', focused, at + 1);
await page.keyboard.press('ArrowLeft');
await expect('arrow left goes to the branch above', focused, above);
await page.keyboard.press('ArrowLeft');
await expect('arrow left closes it', () => page.evaluate(() => document.activeElement.getAttribute('aria-expanded')), 'false');
await page.keyboard.press('ArrowRight');
await expect('arrow right opens it', () => page.evaluate(() => document.activeElement.getAttribute('aria-expanded')), 'true');
await page.keyboard.press('ArrowRight');
await expect('arrow right again steps in', focused, above + 1);
await page.keyboard.press('End');
await expect('end goes to the last row', focused, rows.length - 1);
await page.keyboard.press('Home');
await expect('home goes to the first row', focused, 0);
await tree.getByRole('treeitem', { selected: true }).focus();
await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
await expect('enter opens the page of a row', currentId, rows[at + 1][0]);
await page.keyboard.press('ArrowUp');
await page.keyboard.press('Space');
await expect('so does the space bar', currentId, start);
await shot('tree-focus');

// Shortcuts, from the manager and from inside the story.
const go = async (keys, step, by) => {
  const to = neighbour(all, currentId(), step, by)[0];
  await page.keyboard.press(keys);
  await expect(`${keys} goes to the ${step > 0 ? 'next' : 'previous'} ${by}`, currentId, to);
  // The selection follows the URL a few milliseconds later, and the next shortcut starts from the selection.
  await tree.locator(`[aria-selected=true][href*="${to}"]`).waitFor();
};
await open(`/story/${start}/controls`);
await frame().getByRole('button', { name: 'Button' }).waitFor();
await page.locator('body').click({ position: { x: 700, y: 450 } });
await go('Alt+ArrowRight', 1, 'page');
await go('Alt+ArrowDown', 1, 'component');
await go('Alt+ArrowUp', -1, 'component');
await go('Alt+ArrowRight', 1, 'page');
await frame().getByRole('button', { name: 'Button' }).click();
await go('Alt+ArrowRight', 1, 'page');
await frame().getByRole('button', { name: 'Button' }).click();
await go('Alt+ArrowLeft', -1, 'page');
out.shortcuts = { fromTheStory: true };
await page.keyboard.press('ControlOrMeta+Shift+ArrowDown');
out.shortcuts.expandAll = (await expectTree('expand all opens every branch', { [ALL]: true })).length;
await page.keyboard.press('ControlOrMeta+Shift+ArrowUp');
out.shortcuts.collapseAll = (await expectTree('collapse all leaves the sections open, and nothing below them', {})).length;
await shot('collapsed');

// Search: recently opened, fuzzy results with the match marked, keys, nothing found.
const results = async () => (await sidebar.getByRole('option').allInnerTexts()).map((text) => text.split('\n').join(' | '));
const story = named(start);
const component = all[all.findLastIndex((row, index) => index < all.indexOf(story) && row[3] < story[3])];
const pathTo = (row) => all.filter((branch) => leadingTo(all, row[0])[branch[0]]).map((branch) => branch[1]).join(' / ');
await page.keyboard.press('ControlOrMeta+k');
await expect('the search shortcut focuses the field', searchHasFocus, true);
await sidebar.getByText('Recently opened').waitFor();
out.search = { recent: await results() };
await shot('search-recent');
// The name of the component, short of its last letters.
await search.fill(component[1].slice(0, -2).toLowerCase());
await expect('a component is found by the start of its name', async () => (await results()).includes(`${component[1]} | ${pathTo(component)}`), true);
await expect('and stands for its pages', async () => (await results()).filter((result) => result.endsWith(` | ${pathTo(story)}`)), []);
await expect('the match is marked', () => sidebar.locator('.sb-result mark').first().innerText(), component[1].slice(0, -2));
await shot('search-results');
// The same name with a letter missing, and the start of the story's.
out.search.typo = `${component[1].slice(0, 2)}${component[1].slice(3)} ${story[1].slice(0, 4)}`.toLowerCase();
await search.fill(out.search.typo);
await expect('a typo and two words still find it', async () => (await results()).includes(`${story[1]} | ${pathTo(story)}`), true);
await search.fill('o');
await sidebar.getByRole('option').nth(1).waitFor();
const second = await sidebar.getByRole('option').nth(1).getAttribute('href');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
await expect('arrow down and enter open the second result', () => second.endsWith(pathname()), true);
await expect('the field is empty after choosing', () => search.inputValue(), '');
await tree.getByRole('treeitem', { selected: true }).waitFor();
await search.fill('zzzz');
await sidebar.getByText('No components found').waitFor();
await shot('search-nothing');
await page.keyboard.press('Escape');
await expect('escape empties the field first', async () => [await search.inputValue(), await searchHasFocus()], ['', true]);
await page.keyboard.press('Escape');
await expect('escape again leaves the search', async () => [await tree.isVisible(), await searchHasFocus()], [true, false]);

// The tree stays where it was while a list stands in for it.
await page.setViewportSize({ width: 1440, height: 400 });
await page.keyboard.press('ControlOrMeta+Shift+ArrowDown');
await expectTree('expand all, again', { [ALL]: true });
await tree.evaluate((el) => el.scrollTo(0, 300));
await search.focus();
await sidebar.getByText('Recently opened').waitFor();
await page.keyboard.press('Escape');
await expect('the tree keeps its scroll position through a search', () => tree.evaluate((el) => el.scrollTop), 300);
await page.keyboard.press('ControlOrMeta+Shift+ArrowUp');
await expectTree('collapse all, again', {});
await page.setViewportSize({ width: 1440, height: 900 });

// The tag filter: in the URL, and rendered by the server.
const [written, count] = [...countTags(all)].find(([tag]) => tag !== DOCS_TAG && tag !== 'play-fn');
await sidebar.getByRole('button', { name: 'Tag filters' }).click();
await expect('a tag that was written on a story is offered, with its count', () => page.getByRole('menuitemcheckbox', { name: written }).innerText(), `${written}\n${count}`);
await page.waitForTimeout(250);
await shot('tag-filter');
await page.getByRole('menuitemcheckbox', { name: /Play/ }).click();
await page.waitForURL(/tags=play-fn/);
await page.keyboard.press('Escape');
const playing = filterByTags(all, ['play-fn']);
out.tags = { play: (await expectTree('only the branches with a story that plays are left', {}, { tags: ['play-fn'] })).map(([name]) => name) };
await page.reload();
await ready(page);
await expectTree('the server renders the filtered tree', leadingTo(playing, currentId()), { tags: ['play-fn'] });
await shot('tag-filtered');
// The page that is open may not be in the filtered tree. Next story then goes to the first page that is.
await page.locator('body').click({ position: { x: 700, y: 450 } });
const next = neighbour(playing, currentId(), 1, 'page')[0];
await page.keyboard.press('Alt+ArrowRight');
await expect('next story stays inside the filter', currentId, next);
await sidebar.getByRole('button', { name: 'Tag filters' }).click();
await page.getByRole('menuitem', { name: 'Show everything' }).click();
await page.waitForURL((url) => !url.search.includes('tags'));

// The settings menu and its pages.
await open(`/story/${start}/controls`);
await sidebar.getByRole('button', { name: 'Settings' }).click();
await page.getByRole('menuitem', { name: /Keyboard shortcuts/ }).waitFor();
await page.waitForTimeout(250);
await shot('settings-menu');
await page.getByRole('menuitem', { name: /Keyboard shortcuts/ }).click();
await page.waitForURL(/settings\/shortcuts/);
await page.getByRole('menu').waitFor({ state: 'detached' });
out.settings = { shortcuts: await page.getByTestId('settings').locator('tbody tr').count() };
await shot('settings-shortcuts', { x: 0, y: 0, width: 1440, height: 900 });
await page.getByRole('link', { name: 'About' }).click();
await page.waitForURL(/settings\/about/);
await shot('settings-about', { x: 0, y: 0, width: 1440, height: 900 });
await page.getByRole('link', { name: 'Close settings page' }).click();
await expect('closing a settings page goes back', pathname, `/story/${start}/controls`);
await page.keyboard.press('ControlOrMeta+,');
await page.waitForURL(/settings\/about/);

out.hydrationErrors = await page.evaluate(() => window.__sbRecoverable);
out.problems = problems;
console.log(JSON.stringify(out, null, 2));
await browser.close();
process.exit(problems.length > 0 ? 1 : 0);
