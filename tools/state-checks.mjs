// Checks on the state model. Usage: node tools/state-checks.mjs <base> [--static]
//  1. Typing fast in a control while every answer from the server is 200 ms late: no value may jump back.
//  2. Static build: changing args and the toolbar's tools makes no request at all.
//  3. Static build: a story page opened on its own renders, and nothing throws.
//  4. Static build: the answers every page shares arrive a second late. The page stays what the server made, and then comes to life.
import { chromium } from 'playwright-core';

const base = process.argv[2];
const isStatic = process.argv.includes('--static');
const browser = await chromium.launch({ channel: 'chrome' });
const out = {};
const frame = (page) => page.frameLocator('iframe[data-story-frame]');

{
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto(`${base}/story/example-button--primary/controls`);
  await frame(page).getByRole('button', { name: 'Button' }).waitFor();
  // From here on, everything the server says arrives 200 ms late.
  await page.route('**/*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    await route.continue();
  });
  const requests = [];
  page.on('request', (request) => requests.push(request.url().replace(new URL(base).origin, '')));
  const label = page.getByLabel('Set label');
  await label.fill('');
  await page.evaluate(() => {
    window.__seen = [];
    const input = document.querySelector('[aria-label="Set label"]');
    const sample = () => {
      if (window.__seen.at(-1) !== input.value) window.__seen.push(input.value);
      requestAnimationFrame(sample);
    };
    sample();
  });
  const text = 'The quick brown fox jumps over the lazy dog';
  await label.pressSequentially(text, { delay: 12 });
  await frame(page).getByRole('button', { name: text }).waitFor();
  await page.waitForTimeout(600);
  const seen = await page.evaluate(() => window.__seen);
  out.typingWithLatency = {
    typed: text.length,
    valuesSeen: seen.length,
    jumpedBack: seen.some((value, i) => i > 0 && (value.length < seen[i - 1].length || !text.startsWith(value))),
    finalValue: seen.at(-1) === text,
    storyShows: await frame(page).getByRole('button').innerText(),
    requestsWhileTyping: requests,
  };

  // The toolbar's tools, which set globals, and args.
  requests.length = 0;
  const choose = async (tool, item) => {
    await page.getByRole('toolbar').getByRole('button', { name: tool }).click();
    await page.getByRole('menuitemradio', { name: item }).click();
  };
  await choose('Background', 'Dark');
  await choose('Zoom', '125%');
  await page.getByRole('switch', { name: 'Grid' }).click();
  await page.getByRole('radio', { name: 'large' }).check();
  await frame(page).locator('.storybook-button--large').waitFor();
  await page.waitForTimeout(400);
  out.settingsAndArgs = {
    url: decodeURIComponent(page.url().replace(base, '')),
    story: await frame(page).locator('body').evaluate((body) => ({ background: getComputedStyle(body).backgroundColor, grid: getComputedStyle(body).backgroundImage !== 'none' })),
    zoom: await page.locator('iframe[data-story-frame]:not([data-loading])').evaluate((element) => getComputedStyle(element).zoom),
    requests,
  };
  out.typingWithLatency.problems = problems;
  await page.context().close();
}

if (isStatic) {
  const page = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await page.goto(`${base}/preview/example-button--primary?args=${encodeURIComponent(JSON.stringify({ label: 'On its own' }))}`, { waitUntil: 'networkidle' });
  out.storyPageOnItsOwn = { renders: await page.getByRole('button').innerText(), title: await page.title(), frames: page.frames().length, problems };
  await page.getByRole('button').click();
  out.storyPageOnItsOwn.problemsAfterClick = problems;
}

// A page of a static build does not carry the answers every page shares (the sidebar's rows, the
// statuses, the toolbar): it asks for them next to its scripts and comes to life when they are
// there. Here they are a second late. Until then the page is what the server made, with its
// story painted. Afterwards nothing has moved, nothing was rendered again, and each was asked for once.
if (isStatic) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const asked = [];
  await page.route('**/api/*.json', async (route) => {
    asked.push(new URL(route.request().url()).pathname.split('/').at(-1));
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });
  await page.addInitScript(() => {
    window.__shift = 0;
    new PerformanceObserver((list) => list.getEntries().forEach((entry) => (window.__shift += entry.value))).observe({ type: 'layout-shift', buffered: true });
  });
  const seen = () =>
    page.evaluate(() => ({
      alive: Boolean(window.__sbHydrated),
      rows: document.querySelectorAll('#storybook-explorer-tree .sb-row').length,
      selected: document.querySelector('#storybook-explorer-tree [aria-selected=true]')?.textContent,
      tools: document.querySelectorAll('[data-testid=toolbar] button').length,
    }));
  await page.goto(`${base}/story/example-button--primary/controls`, { waitUntil: 'commit' });
  await frame(page).getByRole('button', { name: 'Button' }).waitFor();
  const before = await seen();
  await page.waitForFunction(() => window.__sbHydrated);
  await page.waitForTimeout(300);
  const after = await seen();
  const rendered = await page.evaluate(() => ({ layoutShift: window.__shift, renderedAgain: window.__sbRecoverable }));
  out.sharedAnswersLate = { asked: asked.sort(), before, after, ...rendered };
  const same = before.rows > 0 && before.rows === after.rows && before.selected === after.selected && before.tools === after.tools;
  if (before.alive || !after.alive || !same || rendered.layoutShift > 0 || rendered.renderedAgain.length > 0 || asked.join() !== 'declared.json,sidebar.json,statuses.json') {
    out.sharedAnswersLate.problem = 'A page of a static build must stay as the server made it until the shared answers are there, ask for each once, and then come to life without a change.';
    process.exitCode = 1;
  }
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
