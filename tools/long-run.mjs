// What a long run costs, and what a step keeps of a large value.
//   A run of `steps` assertions (`Fixture/Recorder/Long`), timed by the story page's own clock: on
//   the page alone, in the manager with the Controls panel open, and with the Interactions panel
//   open. The manager shares its thread with the story, so what a panel does per step is in there.
//   And the size of the fact a run with large values ends with (`LargeValues`), from the tab and
//   as the server kept it.
// Usage: node tools/long-run.mjs [base] [--steps 2000] [--browser chrome|webkit]      base: http://localhost:6700/__storybook (dev) or http://localhost:6701 (static)
// Prints JSON.
import { chromium, webkit } from 'playwright-core';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const base = args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6700/__storybook';
const steps = Number(option('--steps', 2000));
const browserName = option('--browser', 'chrome');
const browser = await (browserName === 'webkit' ? webkit.launch() : chromium.launch({ channel: 'chrome' }));

const LONG = 'fixture-recorder--long';
const LARGE = 'fixture-recorder--large-values';
const query = `?args=${encodeURIComponent(JSON.stringify({ steps }))}`;

/** A page that keeps what story pages say: to it when it is the story page, from its frame when it is the manager. */
async function open() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  const page = await context.newPage();
  page.setDefaultTimeout(300_000);
  await page.addInitScript(() => {
    if (window.top !== window) return;
    window.__heard = [];
    addEventListener('message', ({ data }) => data?.sb === 2 && data.type === 'report' && data.mode === 'fact' && window.__heard.push(data));
  });
  return page;
}
/** The last word of the newest run: how long the page says it took, from its start to the end of its play function. */
const ended = (page, after = 0) =>
  page
    .waitForFunction((after) => window.__heard.slice(after).findLast((message) => message.kind === 'core/render' && /played|failed/.test(message.value.phase)), after)
    .then((handle) => handle.jsonValue())
    .then((message) => ({ phase: message.value.phase, ms: message.value.ms }));

const long = { steps };
{
  const page = await open();
  await page.goto(`${base}/preview/${LONG}/${query}`, { waitUntil: 'load' });
  long.alone = await ended(page);
  await page.context().close();
}
for (const panel of ['controls', 'interactions']) {
  const page = await open();
  await page.goto(`${base}/story/${LONG}/${panel}${query}`, { waitUntil: 'load' });
  long[panel] = await ended(page);
  if (panel === 'interactions') {
    long.rows = await page.getByTestId('step').count();
    // The same run once more, as a run somebody asked for: every row is put back to waiting first.
    const heard = await page.evaluate(() => window.__heard.length);
    await page.getByRole('toolbar', { name: 'Test playback controls' }).getByRole('button', { name: 'Rerun', exact: true }).click();
    long.rerun = await ended(page, heard);
  }
  await page.context().close();
}

const large = {};
{
  const page = await open();
  await page.goto(`${base}/preview/${LARGE}/`, { waitUntil: 'load' });
  await ended(page);
  large.factBytes = await page.evaluate(() => JSON.stringify(window.__heard.findLast((message) => message.kind === 'core/test').value).length);
  large.keptBytes = (await (await page.request.get(`${base}/api/interactions/${LARGE}.json`)).text()).length;
  large.firstHtmlBytes = (await (await page.request.get(`${base}/story/${LARGE}/interactions`)).text()).length;
  await page.context().close();
}

console.log(JSON.stringify({ base, browser: browserName, long, large }, null, 2));
await browser.close();
