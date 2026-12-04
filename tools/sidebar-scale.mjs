// The sidebar with many stories: is the first paint of a deep URL final, and how long do the
// things a user does in it take? Against a build of `node tools/generate.mjs 2000`.
// Usage: node tools/sidebar-scale.mjs [origin] [storyId]
import { chromium } from 'playwright-core';

const origin = process.argv[2] ?? 'http://localhost:6701';
const story = process.argv[3] ?? 'utilities-widget190--selected';
const browser = await chromium.launch({ channel: 'chrome' });
const out = {};
const inView = () => {
  const tree = document.querySelector('#storybook-explorer-tree');
  const row = tree?.querySelector('[aria-selected="true"]');
  if (!tree || !row) return null;
  const [outer, inner] = [tree.getBoundingClientRect(), row.getBoundingClientRect()];
  return { inView: inner.top >= outer.top && inner.bottom <= outer.bottom, scrollTop: tree.scrollTop, rows: tree.childElementCount };
};

// As the server sent it: the manager's modules never arrive. Whatever is right here is right in the first paint.
{
  const bare = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await bare.route('**/*', (route) => (route.request().resourceType() === 'script' ? route.abort() : route.continue()));
  const page = await bare.newPage();
  await page.goto(`${origin}/story/${story}/controls`);
  out.asSent = await page.evaluate(inView);
  await bare.close();
}

const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
// With it: the position at the first paint, every scroll and layout shift of the sidebar after it, and the position at the end.
await page.addInitScript(() => {
  window.__moves = [];
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) for (const source of entry.sources) if (source.node?.closest?.('[data-testid="sidebar"]')) window.__moves.push({ shift: entry.value, at: Math.round(entry.startTime) });
  }).observe({ type: 'layout-shift', buffered: true });
  document.addEventListener('scroll', (event) => event.target.id === 'storybook-explorer-tree' && window.__moves.push({ scrollTop: event.target.scrollTop, at: Math.round(performance.now()) }), true);
  new PerformanceObserver((list) => (window.__firstPaint = Math.round(list.getEntries()[0].startTime))).observe({ type: 'paint', buffered: true });
});
await page.goto(`${origin}/story/${story}/controls`, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__firstPaint !== undefined);
const atFirstPaint = await page.evaluate(inView);
await page.waitForFunction(() => window.__sbRouter?.state.initialized && !window.__sbRouter.state.loaderData.root.partial);
await page.waitForTimeout(1500);
out.deepUrl = { firstPaintMs: await page.evaluate(() => window.__firstPaint), atFirstPaint, afterTheFullList: await page.evaluate(inView), movesInBetween: await page.evaluate(() => window.__moves) };

/** From an action until the frame after it is on screen. */
const timed = async (action, done) => {
  await page.evaluate(() => (window.__t = performance.now()));
  await action();
  await page.waitForFunction(done);
  return page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(() => resolve(Math.round(performance.now() - window.__t)), 0))));
};
const rows = () => page.evaluate(() => document.querySelector('#storybook-explorer-tree').childElementCount);
const key = (keys) => () => page.keyboard.press(keys);
out.rows = { open: await rows() };
out.expandAllMs = await timed(key('ControlOrMeta+Shift+ArrowDown'), () => document.querySelector('#storybook-explorer-tree').childElementCount > 2000);
out.rows.expanded = await rows();
out.nextStoryExpandedMs = await timed(key('Alt+ArrowRight'), () => !location.pathname.includes('--selected'));
out.collapseAllMs = await timed(key('ControlOrMeta+Shift+ArrowUp'), () => document.querySelector('#storybook-explorer-tree').childElementCount < 300);
out.rows.collapsed = await rows();
await page.evaluate(() => (window.__from = location.pathname));
out.nextStoryMs = await timed(key('Alt+ArrowRight'), () => location.pathname !== window.__from);
out.nextComponentMs = await timed(key('Alt+ArrowDown'), () => location.pathname.includes('--docs'));

// Search: per key, from the key press until the results for it are on screen.
const search = page.getByRole('combobox', { name: 'Find components' });
await search.focus();
const perKey = [];
for (const letter of 'widget19 sel') {
  perKey.push(await timed(() => page.keyboard.type(letter), () => true));
}
out.search = { perKeyMs: perKey, results: await page.getByRole('option').count(), first: (await page.getByRole('option').first().innerText()).replace('\n', ' | ') };
await page.keyboard.press('Escape');

// The tag filter, in the browser.
out.filterMs = await timed(
  async () => {
    await page.getByRole('button', { name: 'Tag filters' }).click();
    await page.getByRole('menuitemcheckbox', { name: /Documentation/ }).click();
  },
  () => location.search.includes('tags='),
);
out.rows.filtered = await rows();

console.log(JSON.stringify(out, null, 2));
await browser.close();
