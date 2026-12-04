// How a story follows a range control of the Controls panel that is dragged: an arg changed 60
// times a second, and how many states the story shows. With `--video` it is recorded.
// Usage: pnpm node tools/controls-drag.ts [base] [--video <dir>]
import { chromium } from 'playwright-core';

/** What this script keeps on a page: the widths the slider showed, and what the story showed. */
declare const window: Window &
  typeof globalThis & {
    __changes: number[];
    __shown: { value: string | null; at: number }[];
  };

const args = process.argv.slice(2);
const base = args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6700/__turbobook';
const video = args.includes('--video') ? args[args.indexOf('--video') + 1] : undefined;
const browser = await chromium.launch({
  channel: 'chrome',
  ignoreDefaultArgs: ['--disable-ipc-flooding-protection'],
});
const out: Record<string, unknown> = { base };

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
