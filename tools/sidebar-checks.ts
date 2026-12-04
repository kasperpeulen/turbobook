// The sidebar, checked in a browser: the first paint, what the tree says of itself to a screen
// reader, its keys, shortcuts (also from inside the story), search, the tag filter, the settings
// pages, and that typing in a control leaves it alone.
//
// What the tree should show is worked out from the story index (`api/sidebar.json`) with the rules
// of `shared/tree.ts`, which have their own tests. Nothing here writes the rows out by hand, so a
// story more or less in `host/` changes nothing.
//
// Usage: node tools/sidebar-checks.ts [origin] [--browser chromium|webkit|firefox] [--shots <dir>]
// `chromium` is system Chrome. The other two are Playwright's: `pnpm exec playwright-core install webkit firefox`.
import { mkdirSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

import * as playwright from 'playwright-core';
import type { Page } from 'playwright-core';

import {
  ALL,
  countTags,
  DOCS_TAG,
  filterRows,
  isLeaf,
  isOpenIn,
  leadingTo,
  neighbour,
  visibleRows,
  type Open,
  type Row,
} from '../packages/turbobook/src/shared/tree.ts';
import type { Notes } from './heard.ts';

/** What the tag filter leaves of some rows. */
const filterByTags = (rows: Row[], tags: string[]) => filterRows(rows, { tags, statuses: [] }, {});

/** What this script keeps on the manager's page: where the tree was after every frame, how often a link of the sidebar changed, and the stories whose run in this tab is over. */
declare const window: Window &
  typeof globalThis & {
    __frames: [began: number, top: number][];
    __links: number;
    __ended: string[];
  };

const option = (name: string) =>
  process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const origin = process.argv[2]?.startsWith('http')
  ? process.argv[2]
  : 'http://localhost:6700/__turbobook';
const engine = (option('--browser') ?? 'chromium') as 'chromium' | 'webkit' | 'firefox';
const shots = option('--shots');
if (shots) mkdirSync(shots, { recursive: true });
const browser = await playwright[engine].launch(engine === 'chromium' ? { channel: 'chrome' } : {});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: shots ? 2 : 1,
});
// The stories whose run in this tab has said its last word, as the manager hears it.
await context.addInitScript(() => {
  if (window.top !== window) return;
  window.__ended = [];
  addEventListener(
    'message',
    ({ data }) =>
      data?.turbobook === 2 &&
      data.kind === 'core/render' &&
      /played|failed/.test(data.value?.phase) &&
      window.__ended.push(data.storyId),
  );
});
const page = await context.newPage();
const problems: string[] = [];
const watch = (page: Page) => {
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
};
watch(page);
const out: Notes = { browser: `${engine} ${browser.version()}` };
/** Waits until `read()` gives `expected`. What happens after a key or a click is never there at once. */
const expect = async <Read>(name: string, read: () => Read | Promise<Read>, expected: unknown) => {
  let actual: Read | undefined;
  for (const end = Date.now() + 5000; Date.now() < end; await page.waitForTimeout(50)) {
    actual = await read();
    if (JSON.stringify(actual) === JSON.stringify(expected)) return actual;
  }
  problems.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  return actual!;
};
const shot = async (name: string, clip = { x: 0, y: 0, width: 620, height: 520 }) =>
  shots && (await page.screenshot({ path: path.join(shots, `${name}.png`), clip }));
const sidebar = page.getByTestId('sidebar');
const tree = page.getByRole('tree', { name: 'Stories' });
const search = page.getByRole('combobox', { name: 'Find components' });
const searchHasFocus = () => search.evaluate((el) => el === document.activeElement);
const frame = () => page.frameLocator('[data-testid="canvas"] iframe');
/** Where the page is, from the manager's root on: `/story/<id>`. */
const pathname = () =>
  new URL(page.url()).pathname.slice(new URL(origin).pathname.replace(/\/$/, '').length);
const currentId = () => pathname().split('/')[2];
const ready = (page: Page) => page.waitForFunction(() => window.__turbobookHydrated);
const open = async (url: string) => {
  await page.goto(`${origin}${url}`);
  await ready(page);
};

/** Every row of the project: [id, name, type, depth, tags]. */
const all: Row[] = await (await fetch(`${origin}/api/sidebar.json`)).json();
const named = (id: string) => all.find((row) => row[0] === id)!;
/** The place of a row among the rows under the same branch, found the slow way: "2 of 5". */
const placeOf = (rows: Row[], index: number) => {
  const above = (at: number) =>
    rows.findLastIndex((row, before) => before < at && row[3] < rows[at][3]);
  const set = rows.flatMap((row, at) =>
    row[3] === rows[index][3] && above(at) === above(index) ? [at] : [],
  );
  return `${set.indexOf(index) + 1} of ${set.length}`;
};
/** What a row says of itself: its name, its level, its place, and open or closed (a branch) or selected or not (a page). */
const said = (rows: Row[], index: number, isOpen: (row: Row) => boolean, current: string) => {
  const row = rows[index];
  return [
    row[1],
    row[3] + 1,
    placeOf(rows, index),
    isLeaf(row) ? (row[0] === current ? 'selected' : '') : isOpen(row) ? 'open' : 'closed',
  ];
};
const treeSays = () =>
  tree.getByRole('treeitem').evaluateAll((items) =>
    items.map((item) => {
      const is = (name: string) => item.getAttribute(`aria-${name}`);
      return [
        item.textContent,
        Number(is('level')),
        `${is('posinset')} of ${is('setsize')}`,
        ({ true: 'open', false: 'closed' } as Record<string, string>)[is('expanded')!] ??
          (is('selected') === 'true' ? 'selected' : ''),
      ];
    }),
  );
/** The tree shows the rows that `opened` leaves of the project (or of what `tags` leave of it), and says so. */
const expectTree = (
  name: string,
  opened: Open,
  { tags = [] as string[], current = currentId() } = {},
) => {
  const rows = visibleRows(filterByTags(all, tags), isOpenIn(opened));
  return expect(
    name,
    treeSays,
    rows.map((row, index) => said(rows, index, isOpenIn(opened), current)),
  );
};
/** Which row has focus, as its place in the tree. */
const focused = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('[role=tree] > *')].indexOf(document.activeElement!),
  );
const start = 'example-button--primary';

// The first paint of a deep URL: the selected row is in view before any of the manager's JavaScript
// runs, and nothing moves it afterwards. In a low window, so that the tree has to scroll to show it.
{
  const deepest = all.filter(isLeaf).reduce((a, b) => (b[3] > a[3] ? b : a));
  const url = `${origin}/story/${deepest[0]}`;
  const low = { viewport: { width: 1440, height: 300 }, deviceScaleFactor: shots ? 2 : 1 };
  const place = () => {
    const tree = document.querySelector('[role=tree]')!;
    const row = tree.querySelector('[aria-selected=true]')!;
    const [outer, inner] = [tree.getBoundingClientRect(), row.getBoundingClientRect()];
    return {
      inView: outer.height > 0 && inner.top >= outer.top && inner.bottom <= outer.bottom,
      scrollTop: tree.scrollTop,
    };
  };
  /** Where the tree is after every frame: [when the frame began, where the tree was when it was done]. */
  const record = () => {
    window.__frames = [];
    // A message that is sent while a frame is made arrives when that frame is done.
    const done = new MessageChannel();
    done.port1.onmessage = ({ data: began }) =>
      window.__frames.push([began, document.querySelector('[role=tree]')!.scrollTop]);
    const frame = (began: number) => {
      if (document.querySelector('[role=tree]')) done.port2.postMessage(began);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };
  /**
   * The places the tree was painted in: one, if nothing moved. A browser makes frames before it
   * paints anything (WebKit does, with the tree in the page already), so the frames count from the
   * one that brought the first contentful paint.
   */
  const read = async (page: Page) => {
    await page.waitForTimeout(500);
    const painted = await page.evaluate(() => {
      const first = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
      const from = Math.max(
        0,
        window.__frames.findLastIndex(([began]) => began <= first),
      );
      return [...new Set(window.__frames.slice(from).map(([, top]) => top))];
    });
    return { ...(await page.evaluate(place)), painted };
  };
  out.firstPaint = { page: deepest[0] };

  // The manager's modules never arrive: this is the page as the server sent it.
  const bare = await browser.newContext(low);
  await bare.addInitScript(record);
  await bare.route('**/*', (route) =>
    route.request().resourceType() === 'script' ? route.abort() : route.continue(),
  );
  const before = await bare.newPage();
  await before.goto(url);
  const asSent = (out.firstPaint.asSent = await read(before));
  if (shots)
    await before.screenshot({
      path: path.join(shots, `first-paint-${engine}.png`),
      clip: { x: 0, y: 0, width: 300, height: 300 },
    });
  await expect(
    'the selected row is in view in the page as the server sent it',
    () => asSent.inView,
    true,
  );
  await expect(
    'the tree had to scroll for it, or this proves nothing',
    () => asSent.scrollTop > 0,
    true,
  );
  await expect('it was there in the first frame that was painted', () => asSent.painted, [
    asSent.scrollTop,
  ]);
  await bare.close();

  // With them: the tree is in that same place in every frame, until after hydration.
  const whole = await browser.newContext(low);
  await whole.addInitScript(record);
  const after = await whole.newPage();
  watch(after);
  await after.goto(url);
  await after.waitForFunction(
    () => window.__turbobookHydrated && window.__turbobookQueries.getQueryData(['sidebar']),
  );
  const hydrated = (out.firstPaint.hydrated = await read(after));
  await expect('nothing moves the tree until after hydration', () => hydrated.painted, [
    asSent.scrollTop,
  ]);
  await expect('the selected row is still in view after hydration', () => hydrated.inView, true);

  // The same page in two pieces, with a pause before the end of the tree: a slow connection. The
  // browser may not paint the first piece, or the tree would show its top and jump.
  const pieces = http.createServer(async (request, response) => {
    const answer = await fetch(new URL(request.url!, origin));
    const body = Buffer.from(await answer.arrayBuffer());
    response.writeHead(answer.status, { 'content-type': answer.headers.get('content-type') ?? '' });
    const cut = body.indexOf('<script id="turbobook-tree-placed"');
    if (cut < 0) return response.end(body);
    response.write(body.subarray(0, cut));
    setTimeout(() => response.end(body.subarray(cut)), 400);
  });
  await new Promise<void>((resolve) => pieces.listen(0, resolve));
  const slow = await browser.newContext(low);
  await slow.addInitScript(record);
  await slow.route('**/*', (route) =>
    route.request().resourceType() === 'script' ? route.abort() : route.continue(),
  );
  const late = await slow.newPage();
  await late.goto(
    url.replace(
      new URL(origin).origin,
      `http://localhost:${(pieces.address() as AddressInfo).port}`,
    ),
  );
  out.firstPaint.inTwoPieces = await read(late);
  await expect(
    'a page that arrives in two pieces is not painted before its tree is placed',
    () => out.firstPaint.inTwoPieces.painted,
    [asSent.scrollTop],
  );
  await slow.close();
  pieces.close();

  // Every row is indented by its level, however deep.
  const indents = await after
    .getByRole('treeitem')
    .evaluateAll((items) =>
      items.map((item) => [
        Number(item.getAttribute('aria-level')),
        parseFloat(getComputedStyle(item).paddingLeft),
      ]),
    );
  out.firstPaint.deepestLevel = Math.max(...indents.map(([level]) => level));
  await expect(
    'a row is indented 20 pixels per level',
    () => indents.filter(([level, indent]) => indent !== 8 + (level - 1) * 20),
    [],
  );
  await whole.close();

  // A sidebar that is hidden when the page arrives has no tree to scroll. It is placed when it is shown.
  const hidden = await browser.newContext(low);
  await hidden.addInitScript(() =>
    localStorage.setItem('turbobook:layout', JSON.stringify({ nav: 'hidden' })),
  );
  const later = await hidden.newPage();
  watch(later);
  await later.goto(url);
  await ready(later);
  await later.locator('body').press('Alt+s');
  await expect(
    'a sidebar that was hidden shows the selected row when it is shown',
    async () => (await later.evaluate(place)).inView,
    true,
  );
  await hidden.close();
}

// The tree: what is open follows from the page, and a screen reader hears a tree.
await open(`/story/${start}`);
await frame().getByRole('button', { name: 'Button' }).waitFor();
let opened = leadingTo(all, start);
out.tree = { said: await expectTree('a deep URL opens the way to its page', opened) };
await expect(
  'one row is a stop for the Tab key, the selected one',
  () =>
    tree
      .locator('[tabindex="0"]')
      .evaluateAll((rows) => rows.map((row) => row.getAttribute('aria-selected'))),
  ['true'],
);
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
await expect(
  'arrow left closes it',
  () => page.evaluate(() => document.activeElement!.getAttribute('aria-expanded')),
  'false',
);
await page.keyboard.press('ArrowRight');
await expect(
  'arrow right opens it',
  () => page.evaluate(() => document.activeElement!.getAttribute('aria-expanded')),
  'true',
);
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
const go = async (keys: string, step: 1 | -1, by: 'page' | 'component') => {
  const to = neighbour(all, currentId(), step, by)?.[0];
  await page.keyboard.press(keys);
  await expect(`${keys} goes to the ${step > 0 ? 'next' : 'previous'} ${by}`, currentId, to);
  // The selection follows the URL a few milliseconds later, and the next shortcut starts from the selection.
  await tree.locator(`[aria-selected=true][href*="${to}"]`).waitFor();
};
await open(`/story/${start}`);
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
out.shortcuts.expandAll = (
  await expectTree('expand all opens every branch', { [ALL]: true })
).length;
await page.keyboard.press('ControlOrMeta+Shift+ArrowUp');
out.shortcuts.collapseAll = (
  await expectTree('collapse all leaves the sections open, and nothing below them', {})
).length;
await shot('collapsed');

// Search: recently opened, fuzzy results with the match marked, keys, nothing found.
const results = async () =>
  (await sidebar.getByRole('option').allInnerTexts()).map((text) => text.split('\n').join(' | '));
const story = named(start);
const component =
  all[all.findLastIndex((row, index) => index < all.indexOf(story) && row[3] < story[3])];
const pathTo = (row: Row) =>
  all
    .filter((branch) => leadingTo(all, row[0])[branch[0]])
    .map((branch) => branch[1])
    .join(' / ');
await page.keyboard.press('ControlOrMeta+k');
await expect('the search shortcut focuses the field', searchHasFocus, true);
await sidebar.getByText('Recently opened').waitFor();
out.search = { recent: await results() };
await shot('search-recent');
// The name of the component, short of its last letters.
await search.fill(component[1].slice(0, -2).toLowerCase());
await expect(
  'a component is found by the start of its name',
  async () => (await results()).includes(`${component[1]} | ${pathTo(component)}`),
  true,
);
await expect(
  'and stands for its pages',
  async () => (await results()).filter((result) => result.endsWith(` | ${pathTo(story)}`)),
  [],
);
await expect(
  'the match is marked',
  () => sidebar.locator('.turbobook-result mark').first().innerText(),
  component[1].slice(0, -2),
);
await shot('search-results');
// The same name with a letter missing, and the start of the story's.
out.search.typo =
  `${component[1].slice(0, 2)}${component[1].slice(3)} ${story[1].slice(0, 4)}`.toLowerCase();
await search.fill(out.search.typo);
await expect(
  'a typo and two words still find it',
  async () => (await results()).includes(`${story[1]} | ${pathTo(story)}`),
  true,
);
await search.fill('o');
await sidebar.getByRole('option').nth(1).waitFor();
const second = await sidebar.getByRole('option').nth(1).getAttribute('href');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
await expect(
  'arrow down and enter open the second result',
  () => second!.endsWith(pathname()),
  true,
);
await expect('the field is empty after choosing', () => search.inputValue(), '');
await tree.getByRole('treeitem', { selected: true }).waitFor();
// The story that was opened may play, and a play function that clicks takes the focus into the
// story, also from a field in the manager that someone is typing in. So the search is used again
// once that run is over. (This check failed two times in five when it did not wait.)
await page.waitForFunction((id) => window.__ended.includes(id), currentId());
await search.fill('zzzz');
await sidebar.getByText('No components found').waitFor();
await shot('search-nothing');
await page.keyboard.press('Escape');
await expect(
  'escape empties the field first',
  async () => [await search.inputValue(), await searchHasFocus()],
  ['', true],
);
await page.keyboard.press('Escape');
await expect(
  'escape again leaves the search',
  async () => [await tree.isVisible(), await searchHasFocus()],
  [true, false],
);

// The tree stays where it was while a list stands in for it.
await page.setViewportSize({ width: 1440, height: 400 });
await page.keyboard.press('ControlOrMeta+Shift+ArrowDown');
await expectTree('expand all, again', { [ALL]: true });
await tree.evaluate((el) => el.scrollTo(0, 300));
await search.focus();
await sidebar.getByText('Recently opened').waitFor();
await page.keyboard.press('Escape');
await expect(
  'the tree keeps its scroll position through a search',
  () => tree.evaluate((el) => el.scrollTop),
  300,
);
await page.keyboard.press('ControlOrMeta+Shift+ArrowUp');
await expectTree('collapse all, again', {});
await page.setViewportSize({ width: 1440, height: 900 });

// The tag filter: in the URL, and rendered by the server.
const [written, count] = [...countTags(all)].find(
  ([tag]) => tag !== DOCS_TAG && tag !== 'play-fn',
)!;
await sidebar.getByRole('button', { name: 'Tag filters' }).click();
await expect(
  'a tag that was written on a story is offered, with its count',
  () =>
    page
      .getByRole('menuitemcheckbox', { name: new RegExp(`^${written}\\s*${count}$`) })
      .innerText(),
  `${written}\n${count}`,
);
await page.waitForTimeout(250);
await shot('tag-filter');
await page.getByRole('menuitemcheckbox', { name: /Play/ }).click();
await page.waitForURL(/tags=play-fn/);
await page.keyboard.press('Escape');
const playing = filterByTags(all, ['play-fn']);
out.tags = {
  play: (
    await expectTree(
      'only the branches with a story that plays are left',
      {},
      { tags: ['play-fn'] },
    )
  ).map(([name]) => name),
};
await page.reload();
await ready(page);
// A static build has one page per address, whatever its query: the way to its page is open in it, also when the filter hides that page.
await expectTree(
  'the server renders the filtered tree',
  leadingTo(process.argv.includes('--static') ? all : playing, currentId()),
  { tags: ['play-fn'] },
);
await shot('tag-filtered');
// The page that is open may not be in the filtered tree. Next story then goes to the first page that is.
await page.locator('body').click({ position: { x: 700, y: 450 } });
const next = neighbour(playing, currentId(), 1, 'page')?.[0];
await page.keyboard.press('Alt+ArrowRight');
await expect('next story stays inside the filter', currentId, next);
await sidebar.getByRole('button', { name: 'Tag filters' }).click();
await page.getByRole('menuitem', { name: 'Show everything' }).click();
await page.waitForURL((url) => !url.search.includes('tags'));

// A tag can be left out: `!play-fn`, as a story's own tags say it. The server renders that tree too.
await sidebar.getByRole('button', { name: 'Tag filters' }).click();
await page.getByRole('menuitemcheckbox', { name: /^Play/ }).hover();
await page.getByRole('menuitem', { name: 'Exclude Play' }).click();
await page.waitForURL(/tags=!play-fn|tags=%21play-fn/);
await page.keyboard.press('Escape');
const notPlaying = filterByTags(all, ['!play-fn']);
await page.reload();
await ready(page);
await expectTree(
  'the server renders the tree without them',
  leadingTo(process.argv.includes('--static') ? all : notPlaying, currentId()),
  { tags: ['!play-fn'] },
);
await shot('tag-excluded');
await sidebar.getByRole('button', { name: 'Tag filters' }).click();
await page.getByRole('menuitem', { name: 'Show everything' }).click();
await page.waitForURL((url) => !url.search.includes('tags'));

// Typing in a control. The story follows every key; the sidebar does not render along. Its link to
// the open story is what would show it: it changes when the typing rests, not with every key.
await open(`/story/${start}`);
await frame().getByRole('button', { name: 'Button' }).waitFor();
await tree.evaluate((el) => {
  window.__links = 0;
  new MutationObserver((changes) => (window.__links += changes.length)).observe(el, {
    subtree: true,
    attributeFilter: ['href'],
  });
});
const typed = 'Ten keys..';
await page.getByLabel('Set label').press('ControlOrMeta+a');
await page.getByLabel('Set label').pressSequentially(typed);
await frame().getByRole('button', { name: typed }).waitFor();
await expect(
  'the link to the open story follows the control',
  async () =>
    decodeURIComponent(
      (await tree.getByRole('treeitem', { selected: true }).getAttribute('href'))!.replace(
        /\+/g,
        ' ',
      ),
    ).includes(typed),
  true,
);
out.typing = { keys: typed.length + 1, linkChanges: await page.evaluate(() => window.__links) };
await expect('the sidebar did not render with every key', () => out.typing.linkChanges <= 3, true);

// The settings menu and its pages.
await open(`/story/${start}`);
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
await expect('closing a settings page goes back', pathname, `/story/${start}`);
await page.keyboard.press('ControlOrMeta+,');
await page.waitForURL(/settings\/about/);

out.hydrationErrors = await page.evaluate(() => window.__turbobookRecoverable);
out.problems = problems;
console.log(JSON.stringify(out, null, 2));
await browser.close();
process.exit(problems.length > 0 ? 1 : 0);
