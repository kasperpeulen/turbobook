// The three ways state changes, checked in system Chrome against the dev server.
// Usage: node tools/e2e.ts [origin] [--static]   (static: only the paths that need no server)
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { chromium } from 'playwright-core';

import type { Notes } from './heard.ts';
import { project, projectFile } from './project.ts';
import { verdict } from './verdict.ts';

/** What this script keeps on a page: a mark that a reload would lose, the time of every key, and what the story painted when. */
declare const window: Window &
  typeof globalThis & {
    __marker?: string;
    __keys: number[];
    __paints: { text: string | null; at: number }[];
  };

const origin = process.argv[2] ?? 'http://localhost:6700/__turbobook';
const isStatic = process.argv.includes('--static');
const browser = await chromium.launch({ channel: 'chrome' });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
let problems: string[] = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
// Where a message came from: the browser logs an answer of 404 without its address.
page.on(
  'console',
  (m) => m.type() === 'error' && problems.push(`console: ${m.text()} (${m.location().url})`),
);
/** The answers the server said it does not have. */
const missing: string[] = [];
page.on(
  'response',
  (response) => response.status() === 404 && missing.push(response.url().replace(origin, '')),
);
const out: Notes = {};
const frame = () => page.frameLocator('iframe[data-story-frame]');
const median = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];

// 1. A change from the UI: typing in a control changes the story, without reloading its page.
await page.goto(`${origin}/story/example-button--primary`);
await frame().getByRole('button', { name: 'Button' }).waitFor();
await page.evaluate(() => (window.__marker = 'same document'));
await frame()
  .locator('body')
  .evaluate(() => (window.__marker = 'same story page'));
const label = page.getByLabel('Set label');
await label.fill('');
// Per keystroke: from the key event in the manager until the story page has painted the new label.
await frame()
  .locator('body')
  .evaluate(() => {
    window.__paints = [];
    new MutationObserver(() =>
      requestAnimationFrame(() =>
        window.__paints.push({
          text: document.querySelector('button')!.textContent,
          at: performance.timeOrigin + performance.now(),
        }),
      ),
    ).observe(document.getElementById('turbobook-root')!, {
      subtree: true,
      characterData: true,
      childList: true,
    });
  });
await page.evaluate(() => {
  window.__keys = [];
  document.addEventListener(
    'keydown',
    () => window.__keys.push(performance.timeOrigin + performance.now()),
    true,
  );
});
const text = 'Hello from the controls';
await label.pressSequentially(text, { delay: 60 });
await frame().getByRole('button', { name: text }).waitFor();
await page.waitForTimeout(100);
const keys = await page.evaluate(() => window.__keys);
const paints = await frame()
  .locator('body')
  .evaluate(() => window.__paints);
const latencies = keys
  .map((at, i) => (paints.find((paint) => paint.text === text.slice(0, i + 1))?.at ?? NaN) - at)
  .filter((ms) => !Number.isNaN(ms));
const uiChange = {
  storyShows: await frame().getByRole('button').innerText(),
  url: decodeURIComponent(page.url().replace(origin, '')),
  frameUrl: decodeURIComponent(
    await frame()
      .locator('body')
      .evaluate(() => location.pathname + location.search),
  ),
  storyPageReloaded:
    (await frame()
      .locator('body')
      .evaluate(() => window.__marker)) !== 'same story page',
  keystrokes: latencies.length,
  keyToStoryPaintMs: {
    median: Math.round(median(latencies) * 10) / 10,
    max: Math.round(Math.max(...latencies) * 10) / 10,
  },
  inputKeptUp: (await label.inputValue()) === text,
};
out.uiChange = uiChange;
await page.getByRole('radio', { name: 'large' }).check();
await frame().locator('.storybook-button--large').waitFor();
await page.getByRole('button', { name: 'Reset controls' }).click();
await frame().getByRole('button', { name: 'Button' }).waitFor();
await page.waitForFunction(
  () => document.querySelector<HTMLInputElement>('[aria-label="Set label"]')!.value === 'Button',
);
const afterReset = { url: page.url().replace(origin, ''), label: await label.inputValue() };
out.uiChange.afterReset = afterReset;
// A URL with args, opened cold: the story and the control both show them.
await page.goto(
  `${origin}/story/example-button--primary?args=${encodeURIComponent(JSON.stringify({ label: 'From the URL' }))}`,
);
await frame().getByRole('button', { name: 'From the URL' }).waitFor();
await page.waitForFunction(
  () =>
    document.querySelector<HTMLInputElement>('[aria-label="Set label"]')!.value === 'From the URL',
);
const argsFromUrl = {
  control: await label.inputValue(),
  hydrationErrors: await page.evaluate(() => window.__turbobookRecoverable),
};
out.uiChange.argsFromUrl = argsFromUrl;
await page.goto(`${origin}/story/example-button--primary`);
await frame().getByRole('button', { name: 'Button' }).waitFor();

// 3. A change from the preview: the story is clicked, and the call shows up in the Actions panel.
await page.getByRole('link', { name: 'Actions', exact: true }).click();
await page.getByTestId('rendered').waitFor();
out.previewChange = {
  before: (await page.getByTestId('actions').innerText()).replace(/\s+/g, ' '),
};
await frame().getByRole('button', { name: 'Button' }).click();
await frame().getByRole('button', { name: 'Button' }).click();
// The same call twice in a row is one line that says how often, as in Storybook.
await page.getByTestId('action').getByTestId('times').getByText('2', { exact: false }).waitFor();
const afterTwoClicks = (await page.getByTestId('action').allInnerTexts()).map((text) =>
  text.replace(/\s+/g, ' '),
);
out.previewChange.afterTwoClicks = afterTwoClicks;
// A story that acts on its own: its play function clicks "Log in", which the page then shows.
await page.goto(`${origin}/story/example-page--logged-in?panel=actions`);
await frame().getByRole('button', { name: 'Log out' }).waitFor();
out.previewChange.playFunctionRan = true;

// 2. A change from the server: a story file appears, is renamed, and goes away. No reload.
let serverChange: { oldNameGone: boolean; documentReloaded: boolean } | undefined;
if (!isStatic) {
  await page.goto(`${origin}/story/example-button--primary`);
  await page.evaluate(() => (window.__marker = 'same document'));
  // In the project's own language: the extension of its story files, and its import of the button as Button.stories has it.
  const buttonStories = projectFile('src/stories/Button.stories');
  const file = path.join(project, buttonStories.replace('Button', 'Extra'));
  const importButton = /^import .*\bButton\b.* from '\.\/Button(\.\w+)?';$/m.exec(
    readFileSync(path.join(project, buttonStories), 'utf8'),
  )![0];
  const story = (title: string) =>
    `import preview from '../../.turbobook/preview';\n${importButton}\nconst meta = preview.meta({ title: '${title}', component: Button });\nexport const Fresh = meta.story({ args: { label: 'Fresh' } });\n`;
  try {
    let started = Date.now();
    writeFileSync(file, story('Example/Extra'));
    await page.getByTestId('sidebar').getByRole('treeitem', { name: 'Extra' }).waitFor();
    out.serverChange = { addedShowsAfterMs: Date.now() - started };
    started = Date.now();
    writeFileSync(file, story('Example/Renamed'));
    await page.getByTestId('sidebar').getByRole('treeitem', { name: 'Renamed' }).waitFor();
    out.serverChange.renamedShowsAfterMs = Date.now() - started;
    out.serverChange.oldNameGone =
      (await page.getByTestId('sidebar').getByRole('treeitem', { name: 'Extra' }).count()) === 0;
    // The new story is a real page: navigate to it without a reload.
    await page.getByTestId('sidebar').getByRole('treeitem', { name: 'Renamed' }).click();
    await page.getByTestId('sidebar').getByRole('treeitem', { name: 'Fresh' }).click();
    await frame().getByRole('button', { name: 'Fresh' }).waitFor();
    out.serverChange.newStoryRenders = true;
  } finally {
    rmSync(file, { force: true });
  }
  await page
    .getByTestId('sidebar')
    .getByRole('treeitem', { name: 'Renamed' })
    .waitFor({ state: 'detached' });
  out.serverChange.removedAgain = true;
  // The page that is open shows a story that is gone. It asks again, hears that there is none, and says so.
  out.serverChange.pageOfTheRemovedStory = await page.getByTestId('error-page').innerText();
  out.serverChange.askedAgain = [...new Set(missing)];
  // The browser logs an answer of 404. Those of the story that is gone were asked for on purpose.
  problems = problems.filter(
    (problem) => !(problem.includes('404') && problem.includes('example-renamed--fresh')),
  );
  out.serverChange.documentReloaded =
    (await page.evaluate(() => window.__marker)) !== 'same document';
  serverChange = out.serverChange;
}

out.problems = problems;
await browser.close();
verdict(out, {
  'typing in a control shows it in the story': uiChange.storyShows === text,
  'without reloading the story page': !uiChange.storyPageReloaded,
  'the control kept up with the typing': uiChange.inputKeptUp,
  'a reset puts the control back': afterReset.label === 'Button',
  'a URL with args fills the control': argsFromUrl.control === 'From the URL',
  'and hydrates without an error': argsFromUrl.hydrationErrors.length === 0,
  'two clicks in the story are one line of two actions':
    afterTwoClicks.length === 1 && afterTwoClicks[0].includes('2 times'),
  ...(!isStatic && {
    'a renamed story leaves no row of its old name': serverChange?.oldNameGone === true,
    'a story file that changes reloads no document': serverChange?.documentReloaded === false,
  }),
  'nothing threw, and nothing was logged as an error': problems.length === 0,
});
