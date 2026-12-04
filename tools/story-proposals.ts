// What a story gets when it changes its own args, measured.
// Usage: node tools/story-proposals.ts [base] [--video <dir>]
//
//   controlled   a story whose input shows an arg and calls `updateArgs` on every key: each key is a
//                proposal to the host, and the value comes back as a navigation, at most one per gap.
//                Typed at three speeds, in the manager and alone: are characters lost, does the
//                value jump back, where is the caret after typing in the middle?
//   overwrite    args cross whole. In one gap, does a proposal of the story undo a newer value that
//                the manager just set for another arg?
//   drag         an arg changed 60 times a second, as a range control that is dragged does: how
//                many states the story shows. With `--video` it is recorded.
import { chromium, type Locator, type Page } from 'playwright-core';

/** What this script keeps on a page: the values an input showed, the widths the slider showed, and what the story showed. */
declare const window: Window &
  typeof globalThis & {
    __seen: string[];
    __sampling: number;
    __changes: number[];
    __shown: { value: string | null; at: number }[];
  };

const args = process.argv.slice(2);
const base = args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6700/__turbobook';
const video = args.includes('--video') ? args[args.indexOf('--video') + 1] : undefined;
const origin = new URL(base).origin;
const prefix = new URL(base).pathname.replace(/\/$/, '');
const browser = await chromium.launch({
  channel: 'chrome',
  ignoreDefaultArgs: ['--disable-ipc-flooding-protection'],
});
const out: Record<string, unknown> = { base };
const text = 'The quick brown fox jumps over';

/** Types into the story's input and watches it every frame. */
async function typeAt(page: Page, input: Locator, delay: number) {
  await input.fill('');
  await page.waitForTimeout(300);
  await input.evaluate((element) => {
    window.__seen = [];
    const sample = () => {
      if (window.__seen.at(-1) !== element.ownerDocument.querySelector('input')!.value)
        window.__seen.push(element.ownerDocument.querySelector('input')!.value);
      window.__sampling = requestAnimationFrame(sample);
    };
    sample();
  });
  await input.pressSequentially(text, { delay });
  await page.waitForTimeout(600);
  const seen = await input.evaluate(() => (cancelAnimationFrame(window.__sampling), window.__seen));
  const value = await input.inputValue();
  return {
    msPerKey: delay,
    typed: text.length,
    arrived: value.length,
    lost: text.length - value.length,
    intact: value === text,
    jumpedBack: seen.some((shown, i) => i > 0 && shown.length < seen[i - 1].length),
    finalValue: value,
  };
}
async function caret(page: Page, input: Locator) {
  await input.fill('abcdef');
  await page.waitForTimeout(300);
  await input.evaluate((element: HTMLInputElement) => element.setSelectionRange(3, 3));
  await input.pressSequentially('XYZ', { delay: 120 });
  await page.waitForTimeout(400);
  return {
    typedInTheMiddleOf: 'abcdef',
    expected: 'abcXYZdef',
    got: await input.inputValue(),
    caretAt: await input.evaluate((element: HTMLInputElement) => element.selectionStart),
    caretExpected: 6,
  };
}

// ───────────── controlled input ─────────────
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const controlled: Record<string, object> = (out.controlled = {});
  const places: [string, string, () => Locator][] = [
    [
      'inTheManager',
      `${base}/story/fixture-greeting--controlled-by-its-args/controls`,
      () => page.frameLocator('iframe[data-story-frame]').getByLabel('Name'),
    ],
    [
      'alone',
      `${origin}${prefix}/preview/fixture-greeting--controlled-by-its-args/`,
      () => page.getByLabel('Name'),
    ],
  ];
  for (const [where, url, find] of places) {
    await page.goto(url);
    await find().waitFor();
    const speeds: object[] = [];
    for (const delay of [150, 80, 40]) speeds.push(await typeAt(page, find(), delay));
    controlled[where] = { speeds, caret: await caret(page, find()) };
  }
  await context.close();
}

// ───────────── a proposal against a newer value ─────────────
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${base}/story/fixture-greeting--controlled-by-its-args/controls`);
  const input = page.frameLocator('iframe[data-story-frame]').getByLabel('Name');
  await input.waitFor();
  const results: { expected: string; inManager: string; inStory: string }[] = [];
  for (let round = 0; round < 10; round++) {
    // As a control of the panel does it: the field gets a value and says so.
    const set = (greeting: string) =>
      page.getByLabel('Set greeting').evaluate((field, greeting) => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(
          field,
          greeting,
        );
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }, greeting);
    // The manager sets one arg twice in a row: the first goes to the story at once, the second waits out the gap.
    await set(`first ${round}`);
    await page.waitForTimeout(15);
    await set(`second ${round}`);
    await page.waitForTimeout(15);
    // In that gap the story proposes another arg, from the state it has.
    await input.press('x');
    await page.waitForTimeout(400);
    const inManager = await page.getByLabel('Set greeting').inputValue();
    const inStory = (
      await page.frameLocator('iframe[data-story-frame]').locator('label').innerText()
    ).split(',')[0];
    results.push({ expected: `second ${round}`, inManager, inStory });
  }
  out.overwrite = {
    rounds: results.length,
    newerValueLost: results.filter(
      (result) => result.inManager !== result.expected || result.inStory !== result.expected,
    ).length,
    sample: results.slice(0, 3),
  };
  await context.close();
}

// ───────────── a drag ─────────────
{
  const context = await browser.newContext({
    viewport: { width: 1100, height: 640 },
    ...(video && { recordVideo: { dir: video, size: { width: 1100, height: 640 } } }),
  });
  const page = await context.newPage();
  await page.goto(`${base}/story/fixture-greeting--sized/controls`);
  const story = page.frameLocator('iframe[data-story-frame]');
  await story.locator('p').waitFor();
  // Every value the control itself shows while it is dragged.
  await page.evaluate(() => {
    window.__changes = [];
    const track = document.querySelector('[data-slot=slider-range]')!;
    let last: number | undefined;
    const sample = () => {
      const width = track.getBoundingClientRect().width;
      if (width !== last) window.__changes.push((last = width));
      requestAnimationFrame(sample);
    };
    sample();
  });
  await story.locator('body').evaluate(() => {
    window.__shown = [];
    new MutationObserver(() =>
      window.__shown.push({
        value: document.querySelector('p')!.textContent,
        at: performance.now(),
      }),
    ).observe(document.getElementById('turbobook-root')!, {
      subtree: true,
      characterData: true,
      childList: true,
    });
  });
  // The range control of the Controls panel, dragged with the mouse: back and forth, a mouse event every 16 ms.
  const track = (await page.locator('[data-slot=slider-track]').boundingBox())!;
  const thumb = (await page.locator('[data-slot=slider-thumb]').boundingBox())!;
  const y = thumb.y + thumb.height / 2;
  await page.mouse.move(thumb.x + thumb.width / 2, y);
  await page.mouse.down();
  const started = Date.now();
  for (let step = 0; step <= 180; step++) {
    await page.mouse.move(track.x + track.width * (0.5 + 0.42 * Math.sin(step / 19)), y);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  const seconds = (Date.now() - started) / 1000;
  await page.waitForTimeout(600);
  const shown = await story.locator('body').evaluate(() => window.__shown);
  const gaps = shown
    .slice(1)
    .map((entry, i) => entry.at - shown[i].at)
    .toSorted((a, b) => a - b);
  const drag: Record<string, unknown> = (out.drag = {
    seconds: Math.round(seconds * 10) / 10,
    positionsTheControlShowed: await page.evaluate(() => window.__changes.length),
    statesTheStoryShowed: shown.length,
    perSecond: Math.round((shown.length / seconds) * 10) / 10,
    medianMsBetweenStates: Math.round(gaps[Math.floor(gaps.length / 2)]),
    lastValueArrived:
      shown.at(-1)?.value === (await page.locator('[data-slot=slider] input').inputValue()),
  });
  await context.close();
  if (video) drag.video = await page.video()!.path();
}

console.log(JSON.stringify(out, null, 2));
await browser.close();
