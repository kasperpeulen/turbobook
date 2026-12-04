// The sidebar, checked in system Chrome: search, the tree and its keys, shortcuts (also from inside
// the story), the tag filter and the settings pages.
// Usage: node tools/sidebar-checks.mjs [origin] [--shots <dir>]
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const origin = process.argv[2] ?? 'http://localhost:6700/__storybook';
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : undefined;
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: shots ? 2 : 1 });
const page = await context.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
const out = {};
const expect = (name, actual, expected) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) problems.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  return actual;
};
const shot = async (name, clip = { x: 0, y: 0, width: 620, height: 520 }) => shots && (await page.screenshot({ path: path.join(shots, `${name}.png`), clip }));
const sidebar = page.getByTestId('sidebar');
const tree = page.locator('#storybook-explorer-tree');
const search = page.getByRole('combobox', { name: 'Find components' });
const frame = () => page.frameLocator('[data-testid="canvas"] iframe:not([data-loading])');
const pathname = () => new URL(page.url()).pathname.replace(new URL(origin).pathname, '');
const rowNames = () => tree.locator('.sb-row').allInnerTexts();
const open = async (url) => {
  await page.goto(`${origin}${url}`);
  await page.waitForFunction(() => window.__sbRouter?.state.initialized);
};

// The tree: what is open follows from the page, and the arrow keys walk it.
await open('/story/example-button--primary/controls');
await frame().getByRole('button', { name: 'Button' }).waitFor();
out.tree = { rows: await rowNames() };
expect('rows for a deep URL', out.tree.rows.slice(0, 7), ['Example', 'Button', 'Docs', 'Primary', 'Secondary', 'Large', 'Small']);
await shot('tree');
await tree.hover();
await tree.getByRole('button', { name: 'Header' }).hover();
await page.waitForTimeout(250);
await shot('tree-hover');
await tree.getByRole('link', { name: 'Primary' }).focus();
await page.keyboard.press('ArrowDown');
expect('arrow down moves focus', await page.evaluate(() => document.activeElement.textContent), 'Secondary');
await page.keyboard.press('ArrowLeft');
expect('arrow left goes to the parent', await page.evaluate(() => document.activeElement.textContent), 'Button');
await page.keyboard.press('ArrowLeft');
expect('arrow left closes it', await page.evaluate(() => document.activeElement.getAttribute('aria-expanded')), 'false');
await page.keyboard.press('ArrowRight');
await page.keyboard.press('ArrowRight');
expect('arrow right opens it and steps in', await page.evaluate(() => document.activeElement.textContent), 'Docs');
await page.keyboard.press('End');
await page.keyboard.press('Enter');
await page.waitForURL(/docs\/introduction/);
out.tree.enterOpens = pathname();
await shot('tree-focus');

// Shortcuts, from the manager and from inside the story.
await open('/story/example-button--primary/controls');
await frame().getByRole('button', { name: 'Button' }).waitFor();
await page.locator('body').click({ position: { x: 700, y: 450 } });
// The selection follows the URL a few milliseconds later, and a shortcut starts from the selection.
const selected = (id) => sidebar.locator(`[aria-current=page][href*="${id}"]`).waitFor();
await page.keyboard.press('Alt+ArrowRight');
await selected('example-button--secondary');
await page.keyboard.press('Alt+ArrowDown');
await selected('example-eventcard--filled');
await page.keyboard.press('Alt+ArrowUp');
await selected('example-button--docs');
await page.keyboard.press('Alt+ArrowRight');
await selected('example-button--primary');
await frame().getByRole('button', { name: 'Button' }).click();
await page.keyboard.press('Alt+ArrowRight');
await selected('example-button--secondary');
await frame().getByRole('button', { name: 'Button' }).click();
await page.keyboard.press('Alt+ArrowLeft');
await selected('example-button--primary');
out.shortcuts = { fromTheStory: true };
await page.keyboard.press('ControlOrMeta+Shift+ArrowDown');
await tree.getByRole('link', { name: 'Logged Out' }).first().waitFor();
out.shortcuts.expandAll = (await rowNames()).length;
await page.keyboard.press('ControlOrMeta+Shift+ArrowUp');
await tree.getByRole('link', { name: 'Primary' }).waitFor({ state: 'detached' });
out.shortcuts.collapseAll = expect('collapse all leaves sections open', await rowNames(), ['Example', 'Button', 'EventCard', 'Header', 'Page', 'Swatch', 'Fixture', 'Deep', 'Every control', 'Introduction']);
await shot('collapsed');

// Search: recently opened, fuzzy results with the match marked, keys, nothing found.
await page.keyboard.press('ControlOrMeta+k');
// The key may come from inside the story, which hands it to the manager as a message: the focus follows a moment later.
expect('the search shortcut focuses the field', await page.waitForFunction((el) => el === document.activeElement, await search.elementHandle(), { timeout: 2000 }).then(() => true, () => false), true);
await sidebar.getByText('Recently opened').waitFor();
out.search = { recent: await sidebar.getByRole('option').allInnerTexts() };
await shot('search-recent');
await search.fill('butt');
out.search.butt = (await sidebar.getByRole('option').allInnerTexts()).map((text) => text.split('\n').join(' | '));
expect('a component stands for its pages', out.search.butt, ['Button | Example']);
expect('the match is marked', await sidebar.locator('.sb-result mark').first().innerText(), 'Butt');
await shot('search-results');
await search.fill('buton prim');
out.search.typo = (await sidebar.getByRole('option').allInnerTexts()).map((text) => text.split('\n').join(' | '));
expect('a typo and two words still find it', out.search.typo, ['Primary | Example / Button']);
await search.fill('lo');
out.search.lo = (await sidebar.getByRole('option').allInnerTexts()).map((text) => text.split('\n').join(' | '));
await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
await page.waitForURL(/logged/);
out.search.enterOpens = pathname();
expect('the field is empty after choosing', await search.inputValue(), '');
await tree.locator('[aria-current="page"]').waitFor();
await search.fill('zzzz');
await sidebar.getByText('No components found').waitFor();
await shot('search-nothing');
await page.keyboard.press('Escape');
expect('escape empties the field first', [await search.inputValue(), await search.evaluate((el) => el === document.activeElement)], ['', true]);
await page.keyboard.press('Escape');
expect('escape again leaves the search', [await tree.isVisible(), await search.evaluate((el) => el === document.activeElement)], [true, false]);

// The tree stays where it was while a list stands in for it.
await page.setViewportSize({ width: 1440, height: 400 });
await page.keyboard.press('ControlOrMeta+Shift+ArrowDown');
await tree.evaluate((el) => el.scrollTo(0, 300));
await search.focus();
await sidebar.getByText('Recently opened').waitFor();
await page.keyboard.press('Escape');
expect('the tree keeps its scroll position through a search', await tree.evaluate((el) => el.scrollTop), 300);
await page.keyboard.press('ControlOrMeta+Shift+ArrowUp');
await page.setViewportSize({ width: 1440, height: 900 });

// The tag filter: in the URL, and rendered by the server.
await sidebar.getByRole('button', { name: 'Tag filters' }).click();
expect('a tag that was written on two stories is offered, with its count', await page.getByRole('menuitemcheckbox', { name: /monochrome/ }).innerText(), 'monochrome\n2');
await page.waitForTimeout(250);
await shot('tag-filter');
await page.getByRole('menuitemcheckbox', { name: /Play/ }).click();
await page.waitForURL(/tags=play-fn/);
await page.keyboard.press('Escape');
await tree.getByRole('button', { name: 'Button' }).waitFor({ state: 'detached' });
out.tags = { play: expect('only the branch with a story that plays is left', await rowNames(), ['Example', 'Page', 'Fixture', 'Deep']) };
await page.reload();
await page.waitForFunction(() => window.__sbRouter?.state.initialized);
out.tags.afterReload = expect('the server renders the filtered tree', await rowNames(), out.tags.play);
await shot('tag-filtered');
// The page that is open is not in the filtered tree. Next story then goes to the first page that is.
await page.locator('body').click({ position: { x: 700, y: 450 } });
await page.keyboard.press('Alt+ArrowRight');
await page.waitForURL(/example-page--docs|example-page--/);
out.tags.nextFromHiddenPage = pathname();
await sidebar.getByRole('button', { name: 'Tag filters' }).click();
await page.getByRole('menuitem', { name: 'Show everything' }).click();
await page.waitForURL((url) => !url.search.includes('tags'));

// The settings menu and its pages.
await open('/story/example-button--primary/controls');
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
await page.waitForURL(/example-button--primary\/controls/);
out.settings.closeGoesBack = pathname();
await page.keyboard.press('ControlOrMeta+,');
await page.waitForURL(/settings\/about/);

out.hydrationErrors = await page.evaluate(() => window.__sbRecoverable);
out.problems = problems;
console.log(JSON.stringify(out, null, 2));
await browser.close();
process.exit(problems.length > 0 ? 1 : 0);
