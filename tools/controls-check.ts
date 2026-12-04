// Every control of the Controls panel, used as a person would, against the story it changes.
// Usage: pnpm node tools/controls-check.ts [base]      base: http://localhost:6700/__turbobook (dev) or http://localhost:6701 (static)
// Prints JSON. `failed` and `problems` should be empty.
import { chromium, type Locator } from 'playwright-core';

import type { RunAsk, TestRun } from '../packages/turbobook/src/shared/contracts.ts';

/** What this script keeps on a page: a mark that a reload would lose, the time of every key, and what the story painted when. */
declare const window: Window &
  typeof globalThis & {
    __marker?: string;
    __keys: number[];
    __paints: { text: string | null; at: number }[];
  };

const base = process.argv[2] ?? 'http://localhost:6700/__turbobook';
// The rows of the panel are of what a run of the story found: its argTypes, and the fields of an
// object arg. A static build ran its stories when it was built. A dev server runs nothing until
// someone asks: this asks for the stories it uses, so what it sees does not depend on what ran before.
const asked = await fetch(`${base}/api/tests/run.json`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    files: ['src/stories/EventCard.stories.tsx', 'src/stories/Page.stories.tsx'],
  } satisfies RunAsk),
}).catch(() => undefined);
if (asked?.ok)
  while (((await (await fetch(`${base}/api/tests.json`)).json()) as TestRun).running)
    await new Promise((resolve) => setTimeout(resolve, 100));
const browser = await chromium.launch({ channel: 'chrome' });
// A time zone that is not UTC and not the server's: dates must still read the same everywhere.
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  timezoneId: 'Pacific/Auckland',
});
const page = await context.newPage();
const problems: string[] = [];
page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
page.on(
  'console',
  (message) => message.type() === 'error' && problems.push(`console: ${message.text()}`),
);

const story = page.frameLocator('iframe[data-story-frame]');
const detail = (name: string) => story.locator(`[data-detail="${name}"]`);
const row = (name: string) => page.locator(`[data-arg="${name}"]`);
const passed = [];
const failed = [];
/** Waits until `read()` gives `expected`; a control that does not reach the story fails here. */
async function expect(name: string, read: () => unknown, expected: unknown) {
  const deadline = Date.now() + 5000;
  let actual: unknown;
  do {
    actual = await Promise.resolve()
      .then(read)
      .catch((error: Error) => `threw: ${error.message.split('\n')[0]}`);
    if (JSON.stringify(actual) === JSON.stringify(expected)) return void passed.push(name);
    await page.waitForTimeout(50);
  } while (Date.now() < deadline);
  failed.push({ name, expected, actual });
}
const text = (locator: Locator) => () => locator.innerText();

await page.goto(`${base}/story/example-eventcard--filled/controls`);
await story.getByRole('heading', { name: 'React Summit' }).waitFor();
await story.locator('body').evaluate(() => (window.__marker = 'same story page'));

// Rows: what is shown, hidden, switched off and read-only.
await expect(
  'a row per arg, hidden ones left out',
  () =>
    page
      .locator('[data-arg]')
      .evaluateAll((rows) => rows.map((element) => element.dataset.arg).join(' ')),
  'title tagline published speaker images perks venue languages slug id onRegister seats rating columns accent size align starts ends days',
);
await expect(
  'a row shows name, description and type, default, control',
  () => row('published').locator('td').allInnerTexts(),
  ['published', 'Is the event open for registration?\nboolean', 'false', 'False\nTrue'],
);
await expect('required mark', () => row('title').getByTitle('Required').count(), 1);
await expect(
  'a control that is switched off shows a dash',
  () => row('id').locator('td').last().innerText(),
  '-',
);
await expect(
  'a function has no control',
  () => row('onRegister').locator('td').last().innerText(),
  '-',
);
await expect(
  'a read-only control is disabled',
  () => page.getByLabel('Set slug').isDisabled(),
  true,
);
await expect(
  'sections in order',
  () => page.locator('[data-testid=controls] td > button[aria-expanded]').allInnerTexts(),
  ['NUMBERS', 'APPEARANCE', 'Layout', 'SCHEDULE'],
);

// text
await page.getByLabel('Set title').fill('Vite Conf');
await expect('text', text(story.getByRole('heading')), 'Vite Conf');
await expect(
  'text with a maximum length counts',
  text(row('tagline').locator('td').last()),
  '33 / 60',
);
// number, key by key: text on its way to a number ("1.", "-") is not thrown away
await page.getByLabel('Set seats').press('ControlOrMeta+a');
await page.getByLabel('Set seats').pressSequentially('-12.5');
await expect('a negative decimal typed key by key', text(detail('Seats')), '-12.5');
await page.getByLabel('Set seats').fill('120');
// boolean, and the row that depends on it
await page
  .getByRole('group', { name: 'Set published' })
  .getByRole('button', { name: 'False' })
  .click();
await expect('boolean', text(story.locator('footer')), 'Registration opens in January');
await expect('a conditional row appears', () => row('draftNote').count(), 1);
await page.getByLabel('Set draftNote').fill('Soon');
await expect('the conditional arg reaches the story', text(story.locator('footer')), 'Soon');
await page
  .getByRole('group', { name: 'Set published' })
  .getByRole('button', { name: 'True' })
  .click();
await expect('a conditional row goes away again', () => row('draftNote').count(), 0);
// number
await page.getByLabel('Set seats').fill('80');
await expect('number', text(detail('Seats')), '80');
await page.getByLabel('Set seats').fill('');
await expect('an emptied number is no value', text(detail('Seats')), 'not set');
// range
await page.getByRole('slider', { name: 'Set rating' }).focus();
await page.keyboard.press('ArrowLeft');
await expect('range', text(detail('Rating')), '4 / 5');
await expect('range shows its value', text(row('rating').locator('td').last()), '0\n4.0 / 5');
// color
await page.getByLabel('Set accent', { exact: true }).fill('rgb(190, 18, 60)');
await expect(
  'color as text',
  () => story.locator('header').evaluate((element) => getComputedStyle(element).backgroundColor),
  'rgb(190, 18, 60)',
);
await expect(
  'the picker follows the text',
  () => page.getByLabel('Set accent with the color picker').inputValue(),
  '#be123c',
);
await page.getByLabel('Set accent with the color picker').fill('#0f766e');
await expect(
  'color from the picker',
  () => page.getByLabel('Set accent', { exact: true }).inputValue(),
  '#0f766e',
);
// date: a string stays a string, and an arg typed `Date` gets a real date
await page.getByLabel('Set starts').fill('2027-07-01T12:30');
await expect(
  'date kept as the string it was',
  text(detail('Starts')),
  '2027-07-01 12:30 UTC (a string)',
);
await page.getByLabel('Set ends').fill('2027-07-03T17:00');
await expect(
  'a Date reaches the story as a Date',
  text(detail('Ends')),
  '2027-07-03 17:00 UTC (a Date)',
);
// object: a value in the tree, then the raw JSON
await page.getByLabel('Set speaker.name').fill('"John Roe"');
await expect(
  'object, edited in the tree',
  text(detail('Speaker')),
  'John Roe, Engineer (React, Vite)',
);
await page.getByRole('button', { name: 'Set speaker as raw JSON' }).click();
await page
  .getByLabel('Set speaker', { exact: true })
  .fill('{"name":"Ann","role":"Designer","topics":["CSS"]}');
await expect('object, edited as JSON', text(detail('Speaker')), 'Ann, Designer (CSS)');
await page.getByLabel('Set speaker', { exact: true }).fill('{"name":');
await expect(
  'half-written JSON keeps the last value',
  text(detail('Speaker')),
  'Ann, Designer (CSS)',
);
await expect(
  'half-written JSON is marked',
  () => page.getByLabel('Set speaker', { exact: true }).getAttribute('aria-invalid'),
  'true',
);
await page
  .getByLabel('Set speaker', { exact: true })
  .fill('{"name":"Ann","role":"Designer","topics":["CSS"]}');
// file
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
await page
  .getByLabel('Set images')
  .setInputFiles({ name: 'pixel.png', mimeType: 'image/png', buffer: png });
await expect(
  'file',
  () =>
    story
      .locator('img')
      .evaluateAll((images: HTMLImageElement[]) =>
        images.map((image) => image.complete && image.naturalWidth),
      ),
  [1],
);
// radio and inline radio
await page
  .getByRole('radiogroup', { name: 'Set size' })
  .getByRole('radio', { name: 'large' })
  .click();
await expect(
  'radio',
  () => story.locator('article').evaluate((element) => element.style.width),
  '560px',
);
await page
  .getByRole('radiogroup', { name: 'Set align' })
  .getByRole('radio', { name: 'center' })
  .click();
await expect(
  'inline radio',
  () => story.locator('article').evaluate((element) => element.style.textAlign),
  'center',
);
// check and inline check
await page.getByRole('group', { name: 'Set days' }).getByRole('checkbox', { name: 'fri' }).click();
await page.getByRole('group', { name: 'Set days' }).getByRole('checkbox', { name: 'wed' }).click();
await expect('check', text(detail('Days')), 'thu, fri');
await page
  .getByRole('group', { name: 'Set perks' })
  .getByRole('checkbox', { name: 'Parking' })
  .click();
await expect(
  'inline check, in the order of the options',
  text(detail('Perks')),
  'lunch, parking, recording',
);
// select and multi-select
await page.getByLabel('Set venue').selectOption({ label: 'Berlin' });
await expect('select', text(detail('Venue')), 'Berlin');
await page.getByLabel('Set venue').selectOption({ label: 'Choose option...' });
await expect("undefined replaces the story's own value", text(detail('Venue')), 'not set');
await page.getByLabel('Set languages').selectOption([{ label: 'English' }, { label: 'German' }]);
await expect('multi-select', text(detail('Languages')), 'en, de');
await expect(
  'the story page was not reloaded',
  () => story.locator('body').evaluate(() => window.__marker),
  'same story page',
);

// The URL holds all of it, a moment after the last change. Opened cold, the story and the controls show the same again.
await page.waitForTimeout(600);
const url = page.url();
const shown = () =>
  story
    .locator('[data-detail]')
    .evaluateAll((items) => items.map((item) => `${item.dataset.detail}: ${item.textContent}`));
const before = await shown();
await page.goto('about:blank');
await page.goto(url);
await story.getByRole('heading', { name: 'Vite Conf' }).waitFor();
await expect('a URL with args, opened cold: the story', shown, before);
await expect(
  'a URL with args, opened cold: a date control',
  () => page.getByLabel('Set ends').inputValue(),
  '2027-07-03T17:00',
);
await expect(
  'a URL with args, opened cold: the cleared select',
  () =>
    page
      .getByLabel('Set venue')
      .evaluate((select: HTMLSelectElement) => select.selectedOptions[0].label),
  'Choose option...',
);
await expect(
  'a URL with args, opened cold: hydration errors',
  () => page.evaluate(() => window.__turbobookRecoverable),
  [],
);

// Sections fold.
await page.getByRole('button', { name: 'Numbers' }).click();
await expect('a folded section hides its rows', () => row('seats').count(), 0);
await expect(
  'a folded section says how much it holds',
  text(page.getByRole('button', { name: 'Numbers' })),
  'NUMBERS\n3 items',
);
await page.getByRole('button', { name: 'Numbers' }).click();

// Reset.
await page.getByRole('button', { name: 'Reset controls' }).click();
await expect('reset: the story', text(story.getByRole('heading')), 'React Summit');
await expect('reset: the URL', () => new URL(page.url()).search, '');
await expect(
  'reset: a text control',
  () => page.getByLabel('Set title').inputValue(),
  'React Summit',
);
await expect(
  'reset: the object tree',
  () => page.getByLabel('Set speaker.name').inputValue(),
  '"Jane Doe"',
);
await expect(
  'reset: the file field',
  () => page.getByLabel('Set images').evaluate((input: HTMLInputElement) => input.files!.length),
  0,
);
await expect(
  'reset: nothing left to reset',
  () => page.getByRole('button', { name: 'Reset controls' }).isDisabled(),
  true,
);

// Typing in a table of many rows: from the key press until the story has painted the new title, measured as `e2e.ts` does.
// (Whether a value jumps back while typing is checked by `state-checks.ts`.)
const title = page.getByLabel('Set title');
await title.fill('');
await story.locator('body').evaluate(() => {
  window.__paints = [];
  new MutationObserver(() =>
    requestAnimationFrame(() =>
      window.__paints.push({
        text: document.querySelector('h3')!.textContent,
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
const typed = 'Typing into a long table';
await title.pressSequentially(typed, { delay: 60 });
await story.getByRole('heading', { name: typed }).waitFor();
await page.waitForTimeout(100);
const keys = await page.evaluate(() => window.__keys);
const paints = await story.locator('body').evaluate(() => window.__paints);
const latencies = keys
  .map((at, i) => paints.find((paint) => paint.text === typed.slice(0, i + 1))?.at! - at)
  .filter((ms) => !Number.isNaN(ms))
  .sort((a, b) => a - b);
const typing = {
  rows: await page.locator('[data-arg]').count(),
  keystrokes: latencies.length,
  keyToStoryPaintMs: {
    median: Math.round(latencies[Math.floor(latencies.length / 2)] * 10) / 10,
    max: Math.round(latencies.at(-1)! * 10) / 10,
  },
  inputKeptUp: (await title.inputValue()) === typed,
};

// The states: every control without a value, and a story with nothing to control.
await page.goto(`${base}/story/example-eventcard--unset/controls`);
await story.getByRole('heading', { name: 'React Summit' }).waitFor();
await expect(
  'unset: a text control waits for text',
  () => page.getByLabel('Set tagline').getAttribute('placeholder'),
  'Edit string...',
);
await expect(
  'unset: a boolean has neither side pressed',
  () => page.getByRole('group', { name: 'Set published' }).locator('[aria-pressed=true]').count(),
  0,
);
await expect(
  'unset: a range shows no value',
  text(row('rating').locator('td').last()),
  '0\n-- / 5',
);
await page
  .getByLabel('Set speaker', { exact: true })
  .fill('{"name":"Sam","role":"Host","topics":[]}');
await expect('unset: an object can be written', text(detail('Speaker')), 'Sam, Host ()');
await page.goto(`${base}/story/example-page--logged-out/controls`);
await expect(
  'no controls',
  text(page.getByTestId('controls').locator('strong')),
  'This story has no controls',
);

if (!typing.inputKeptUp)
  failed.push({
    name: 'the field kept up with the typing',
    expected: typed,
    actual: await title.inputValue(),
  });
console.log(JSON.stringify({ passed: passed.length, failed, typing, problems }, null, 2));
await browser.close();
process.exitCode = failed.length + problems.length > 0 ? 1 : 0;
