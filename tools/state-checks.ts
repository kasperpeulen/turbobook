// Checks on the state model. Usage: node tools/state-checks.ts <base> [--static]
//  1. Typing fast in a control while every answer from the server is 200 ms late: no value may jump back.
//  2. Static build: changing args and the toolbar's tools makes no request at all.
//  3. Static build: a story page opened on its own renders, and nothing throws.
import { chromium, type Page } from 'playwright-core';

import { storyPageUrl } from '../packages/turbobook/src/shared/contracts.ts';
import type { Notes } from './heard.ts';
import { verdict } from './verdict.ts';

/** What this script keeps on the manager's page: every value the control showed. */
declare const window: Window & typeof globalThis & { __seen: string[] };

const base = process.argv[2];
const isStatic = process.argv.includes('--static');
const browser = await chromium.launch({ channel: 'chrome' });
const out: Notes = {};
const frame = (page: Page) => page.frameLocator('iframe[data-story-frame]');
let typing: {
  jumpedBack: boolean;
  finalValue: boolean;
  storyShowsIt: boolean;
  requestsWhileTyping: string[];
  problems: string[];
};
let settingsAndArgs: {
  story: { background: string; grid: boolean };
  zoom: string;
  requests: string[];
  url: string;
};
let alone: { renders: string; title: string; frames: number; problems: string[] } | undefined;

{
  const page = await (
    await browser.newContext({ viewport: { width: 1440, height: 900 } })
  ).newPage();
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto(`${base}/story/example-button--primary`);
  await frame(page).getByRole('button', { name: 'Button' }).waitFor();
  // From here on, everything the server says arrives 200 ms late.
  await page.route('**/*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    await route.continue();
  });
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url().replace(new URL(base).origin, '')));
  const label = page.getByLabel('Set label');
  await label.fill('');
  await page.evaluate(() => {
    window.__seen = [];
    const input = document.querySelector<HTMLInputElement>('[aria-label="Set label"]')!;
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
  const typingWithLatency = {
    typed: text.length,
    valuesSeen: seen.length,
    jumpedBack: seen.some(
      (value: string, i: number) =>
        i > 0 && (value.length < seen[i - 1].length || !text.startsWith(value)),
    ),
    finalValue: seen.at(-1) === text,
    storyShowsIt: (await frame(page).getByRole('button').innerText()) === text,
    requestsWhileTyping: [...requests],
  };
  out.typingWithLatency = typingWithLatency;

  // The toolbar's tools, which set globals, and args.
  requests.length = 0;
  const choose = async (tool: string, item: string) => {
    await page.getByRole('toolbar').getByRole('button', { name: tool }).click();
    await page.getByRole('menuitemradio', { name: item }).click();
  };
  await choose('Background', 'dark');
  // Zoom is Storybook's: a field behind the percentage.
  await page.getByRole('toolbar').getByRole('button', { name: /^Zoom/ }).click();
  await page.getByRole('textbox', { name: 'Zoom percentage' }).fill('125');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.getByRole('switch', { name: 'Grid' }).click();
  await page.getByRole('radio', { name: 'large' }).check();
  await frame(page).locator('.storybook-button--large').waitFor();
  await page.waitForTimeout(400);
  settingsAndArgs = {
    url: decodeURIComponent(page.url().replace(base, '')),
    story: await frame(page)
      .locator('body')
      .evaluate((body) => ({
        background: getComputedStyle(body).backgroundColor,
        grid: getComputedStyle(body).backgroundImage !== 'none',
      })),
    zoom: await page
      .locator('iframe[data-story-frame]:not([data-loading])')
      .evaluate((element) => getComputedStyle(element).zoom),
    requests,
  };
  out.settingsAndArgs = settingsAndArgs;
  typing = { ...typingWithLatency, problems };
  out.typingWithLatency.problems = problems;
  await page.context().close();
}

if (isStatic) {
  const page = await (
    await browser.newContext({ viewport: { width: 800, height: 600 } })
  ).newPage();
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  // The contract's URL. Written here by hand it had no slash after the story's id, and the page asked for an `entry.js` that is not there.
  const { origin, pathname } = new URL(base);
  await page.goto(
    origin +
      storyPageUrl(pathname.replace(/\/$/, ''), {
        storyId: 'example-button--primary',
        args: { label: 'On its own' },
        globals: {},
      }),
    { waitUntil: 'networkidle' },
  );
  alone = {
    renders: await page.getByRole('button').innerText(),
    title: await page.title(),
    frames: page.frames().length,
    problems,
  };
  out.storyPageOnItsOwn = alone;
  await page.getByRole('button').click();
  out.storyPageOnItsOwn.problemsAfterClick = problems;
}
await browser.close();
verdict(out, {
  'a typed value never jumps back while answers are late': !typing.jumpedBack,
  'the control ends at what was typed': typing.finalValue,
  'and so does the story': typing.storyShowsIt,
  'nothing threw while typing': typing.problems.length === 0,
  'the toolbar sets the background': settingsAndArgs.story.background === 'rgb(51, 51, 51)',
  'and the grid': settingsAndArgs.story.grid,
  'and the zoom': settingsAndArgs.zoom === '1.25',
  ...(isStatic && {
    'a static build asks nothing for args': typing.requestsWhileTyping.length === 0,
    'nor for tools': settingsAndArgs.requests.length === 0,
    'a story page opened alone renders': alone?.renders === 'On its own',
    'and nothing on it threw or logged an error': alone?.problems.length === 0,
  }),
});
