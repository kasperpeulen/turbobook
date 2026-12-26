// Records what moves after first paint. Usage: node tools/shift.ts <base> <label> [--docs /docs/example-button--docs]
//   docs page: layout-shift entries and the height of every story frame over time, on load, reload and scroll
//   story view: what the canvas shows, frame by frame, while switching stories (old story, blank, new story)
import { mkdirSync, writeFileSync } from 'node:fs';

import { chromium, type Page } from 'playwright-core';

import { verdict } from './verdict.ts';

/** A layout shift, as Chrome reports it. Not in TypeScript's own types of the DOM. */
type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean };
type Shift = { at: number; value: number; input: boolean };
type Heights = { at: number; heights: number[] };
/** What this script keeps on the manager's page: the layout shifts, the heights of the frames, and what the canvas showed. */
declare const window: Window &
  typeof globalThis & {
    __shifts: Shift[];
    __heights: Heights[];
    __canvas: { at: number; state: string }[];
  };

const [base, label, ...rest] = process.argv.slice(2);
const docs = rest.includes('--docs')
  ? rest[rest.indexOf('--docs') + 1]
  : '/docs/example-button--docs';
mkdirSync(`shots/film-${label}`, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const out: Record<string, unknown> = { label };

const watchLayout = () => {
  if (window !== window.top) return;
  window.__shifts = [];
  window.__heights = [];
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as LayoutShift[])
      window.__shifts.push({
        at: Math.round(entry.startTime),
        value: Number(entry.value.toFixed(4)),
        input: entry.hadRecentInput,
      });
  }).observe({ type: 'layout-shift', buffered: true });
  const tick = () => {
    // Not of the canvas, which is there out of sight.
    const heights = [...document.querySelectorAll('.turbobook-page iframe')].map((frame) =>
      Math.round(frame.getBoundingClientRect().height),
    );
    if (JSON.stringify(window.__heights.at(-1)?.heights) !== JSON.stringify(heights))
      window.__heights.push({ at: Math.round(performance.now()), heights });
    requestAnimationFrame(tick);
  };
  document.addEventListener('DOMContentLoaded', tick);
};
const read = (page: Page) =>
  page.evaluate(() => ({
    shifts: window.__shifts.filter((shift) => !shift.input),
    heights: window.__heights,
  }));
const summarize = ({ shifts, heights }: { shifts: Shift[]; heights: Heights[] }) => ({
  layoutShifts: shifts.length,
  shiftSum: Number(shifts.reduce((sum, shift) => sum + shift.value, 0).toFixed(4)),
  shifts,
  frameHeightChanges: heights.length - 1,
  heights: heights.slice(0, 6),
});

let docsFirstLoad: ReturnType<typeof summarize>;
let docsReload: ReturnType<typeof summarize>;
let docsScrollShifts: number;
let storySwitch: {
  blankPeriods: number;
  layoutShifts: number;
  timeline: { at: number; state: string }[];
} & Record<string, unknown>;

// Docs: first load, reload, then scrolling to the end.
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(watchLayout);
  const page = await context.newPage();
  await page.goto(`${base}${docs}`, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  docsFirstLoad = summarize(await read(page));
  out.docsFirstLoad = docsFirstLoad;
  await page.screenshot({ path: `shots/film-${label}/docs-loaded.png` });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1500);
  docsReload = summarize(await read(page));
  out.docsReload = docsReload;
  await page.evaluate(() => (window.__shifts.length = 0));
  const scroller = page.getByTestId('docs');
  for (let i = 0; i < 12; i++) {
    await scroller.evaluate((element) => element.scrollBy(0, 400));
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(800);
  const scrolled = await read(page);
  docsScrollShifts = scrolled.shifts.length;
  out.docsScroll = {
    layoutShifts: scrolled.shifts.length,
    shiftSum: Number(scrolled.shifts.reduce((sum, shift) => sum + shift.value, 0).toFixed(4)),
    finalHeights: scrolled.heights.at(-1)?.heights,
  };
  await context.close();
}

// Story view: switch stories and sample the canvas every frame.
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(watchLayout);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await page.goto(`${base}/story/example-button--primary`, { waitUntil: 'load' });
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    window.__canvas = [];
    window.__shifts.length = 0;
    const sample = () => {
      // The frame the user sees: the last one that is not hidden.
      const frames = [
        ...document.querySelectorAll<HTMLIFrameElement>('.turbobook-canvas iframe'),
      ].filter(
        (frame) =>
          getComputedStyle(frame).visibility !== 'hidden' &&
          getComputedStyle(frame).opacity !== '0',
      );
      const frame = frames.at(-1);
      let state: string | undefined = 'no frame';
      try {
        const root = frame?.contentDocument?.getElementById('turbobook-root');
        state = root && root.childElementCount > 0 ? frame!.dataset.storyFrame : 'blank';
      } catch {
        state = 'blank';
      }
      if (window.__canvas.at(-1)?.state !== state)
        window.__canvas.push({ at: Math.round(performance.now()), state: state! });
      requestAnimationFrame(sample);
    };
    sample();
  });
  const frames: string[] = [];
  cdp.on('Page.screencastFrame', (frame) => {
    frames.push(frame.data);
    cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, everyNthFrame: 1 });
  for (const name of ['Secondary', 'Large', 'Small', 'Primary']) {
    await page.getByTestId('sidebar').getByRole('treeitem', { name, exact: true }).click();
    await page.waitForTimeout(600);
  }
  await cdp.send('Page.stopScreencast');
  frames.forEach((data, i) =>
    writeFileSync(
      `shots/film-${label}/switch-${String(i).padStart(3, '0')}.jpg`,
      Buffer.from(data, 'base64'),
    ),
  );
  const timeline = await page.evaluate(() => window.__canvas);
  const end = await page.evaluate(() => Math.round(performance.now()));
  // A blank stretch lasts until the next entry, and the last one until now.
  const blanks = timeline.flatMap((entry, i) =>
    entry.state === 'blank' || entry.state === 'no frame'
      ? [(timeline[i + 1]?.at ?? end) - entry.at]
      : [],
  );
  // Every shift: one that follows a click is still a jump of what is on screen.
  const shifts = await page.evaluate(() => window.__shifts);
  storySwitch = {
    switches: 4,
    blankPeriods: blanks.length,
    blankMs: blanks,
    timeline: timeline.slice(0, 14),
    layoutShifts: shifts.length,
    filmFrames: frames.length,
  };
  out.storySwitch = storySwitch;
  await context.close();
}
await browser.close();
// The server returns the whole page for a URL: nothing moves after the first paint.
verdict(out, {
  'a docs page does not shift when it loads': docsFirstLoad.layoutShifts === 0,
  'nor do its frames change height': docsFirstLoad.frameHeightChanges === 0,
  'nor when it is loaded again': docsReload.layoutShifts === 0,
  'nor do its frames then': docsReload.frameHeightChanges === 0,
  'nor while it is scrolled': docsScrollShifts === 0,
  'every story that was picked was shown, the last one last':
    storySwitch.timeline.map((entry) => entry.state).join() ===
    ['primary', 'secondary', 'large', 'small', 'primary']
      .map((name) => `example-button--${name}`)
      .join(),
  'switching stories never shows a blank canvas': storySwitch.blankPeriods === 0,
  'and shifts nothing': storySwitch.layoutShifts === 0,
});
