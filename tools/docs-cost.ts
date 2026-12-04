// What a docs page costs to load, on a static build. Usage: node tools/docs-cost.ts <base> [route=/docs/introduction--docs] [--runs 9] [--tall]
//   --tall   a window tall enough to have every frame of the page in view, so all of them load at once
//
// Every run is a browser with nothing cached. It reports the median of the runs:
//   what the manager's page costs: its HTML, and its requests by kind, as bytes over the wire
//   what the frames cost: how many there are, how many loaded, their requests and bytes
//   when the page is complete: its text painted, the story of every frame in view painted, the
//   run of every frame in view over (which is when an addon's check of a story is over too)
//   and how long the page's one thread was busy in tasks over 50 ms, which the manager and its frames share
import { chromium } from 'playwright-core';

import type { RenderFact } from '../packages/turbobook/src/shared/contracts.ts';
import type { Heard } from './heard.ts';

/** A layout shift and a long task, as Chrome reports them. */
type LayoutShift = PerformanceEntry & { hadRecentInput: boolean };
type Said = { story: string; phase: RenderFact['phase']; at: number };
/** What this script keeps on the manager's page: what its story pages said and when, the long tasks, and how many layout shifts there were. */
declare const window: Window &
  typeof globalThis & {
    __said: Said[];
    __long: { start: number; duration: number }[];
    __shifts: number;
  };

const args = process.argv.slice(2);
const [base, route = '/docs/introduction--docs'] = args.filter(
  (arg) => !arg.startsWith('--') && !/^\d+$/.test(arg),
);
const runs = Number(args.includes('--runs') ? args[args.indexOf('--runs') + 1] : 9);
const viewport = { width: 1440, height: args.includes('--tall') ? 6000 : 900 };
const median = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
const kb = (bytes: number) => Math.round(bytes / 102.4) / 10;

const browser = await chromium.launch({ channel: 'chrome' });
const results: Record<string, number>[] = [];
for (let i = 0; i < runs; i++) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(() => {
    if (window !== window.top) return;
    // What the story pages of the frames say, and when: `rendered` is a story on the page, `played` or `failed` the end of its run.
    window.__said = [];
    window.addEventListener('message', ({ data }: MessageEvent<Heard | null>) => {
      if (data?.turbobook === 2 && data.kind === 'core/render' && data.value?.phase)
        window.__said.push({ story: data.storyId, phase: data.value.phase, at: performance.now() });
    });
    window.__long = [];
    window.__shifts = 0;
    new PerformanceObserver((list) =>
      window.__long.push(
        ...list.getEntries().map((entry) => ({ start: entry.startTime, duration: entry.duration })),
      ),
    ).observe({ type: 'longtask', buffered: true });
    new PerformanceObserver(
      (list) =>
        void (window.__shifts += (list.getEntries() as LayoutShift[]).filter(
          (entry) => !entry.hadRecentInput,
        ).length),
    ).observe({ type: 'layout-shift', buffered: true });
  });
  const page = await context.newPage();
  const requests: { url: string; type: string; top: boolean; bytes: number }[] = [];
  page.on('requestfinished', async (request) => {
    const sizes = await request.sizes().catch(() => undefined);
    if (sizes)
      requests.push({
        url: request.url(),
        type: request.resourceType(),
        top: request.frame() === page.mainFrame(),
        bytes: sizes.responseBodySize + sizes.responseHeadersSize,
      });
  });
  await page.goto(`${base}${route}`, { waitUntil: 'load' });
  // Until every frame in view has said how its run ended, and nothing was said for a moment.
  await page.waitForFunction(
    () => {
      const inView = [...document.querySelectorAll<HTMLIFrameElement>('iframe[data-story-frame]')]
        .filter(
          (frame) =>
            frame.getBoundingClientRect().top < innerHeight &&
            frame.getBoundingClientRect().bottom > 0,
        )
        .map((frame) => frame.dataset.storyFrame!);
      const over = new Set(
        window.__said
          .filter((said) => said.phase === 'played' || said.phase === 'failed')
          .map((said) => said.story),
      );
      return (
        inView.every((story) => over.has(story)) &&
        performance.now() - (window.__said.at(-1)?.at ?? 0) > 500
      );
    },
    undefined,
    { timeout: 20_000 },
  );
  const read = await page.evaluate(() => {
    const frames = [...document.querySelectorAll<HTMLIFrameElement>('iframe[data-story-frame]')];
    const inView = new Set(
      frames
        .filter(
          (frame) =>
            frame.getBoundingClientRect().top < innerHeight &&
            frame.getBoundingClientRect().bottom > 0,
        )
        .map((frame) => frame.dataset.storyFrame),
    );
    const last = (...phases: Said['phase'][]) =>
      Math.max(
        0,
        ...window.__said
          .filter((said) => inView.has(said.story) && phases.includes(said.phase))
          .map((said) => said.at),
      );
    return {
      frames: frames.length,
      framesInView: frames.filter(
        (frame) =>
          inView.has(frame.dataset.storyFrame) &&
          frame.getBoundingClientRect().top < innerHeight &&
          frame.getBoundingClientRect().bottom > 0,
      ).length,
      framesLoaded: frames.filter(
        (frame) =>
          (frame.contentDocument?.getElementById('turbobook-root')?.childElementCount ?? 0) > 0,
      ).length,
      textPaintedMs:
        performance
          .getEntriesByType('paint')
          .find((paint) => paint.name === 'first-contentful-paint')?.startTime ?? 0,
      storiesShownMs: last('rendered'),
      runsOverMs: last('played', 'failed'),
      busyMs: window.__long.reduce((sum, task) => sum + task.duration, 0),
      longestTaskMs: Math.max(0, ...window.__long.map((task) => task.duration)),
      layoutShifts: window.__shifts,
    };
  });
  const sum = (list: typeof requests) => list.reduce((total, request) => total + request.bytes, 0);
  const top = requests.filter((request) => request.top);
  const inFrames = requests.filter((request) => !request.top);
  results.push({
    ...read,
    htmlKB: sum(top.filter((request) => request.type === 'document')),
    managerRequests: top.length,
    managerKB: sum(top),
    managerScriptKB: sum(top.filter((request) => request.type === 'script')),
    managerDataKB: sum(top.filter((request) => request.type === 'fetch' || request.type === 'xhr')),
    frameRequests: inFrames.length,
    frameKB: sum(inFrames),
    // A file is fetched once, however many frames ask for it.
    frameFiles: new Set(inFrames.map((request) => request.url)).size,
  });
  await context.close();
}
await browser.close();

const medians = Object.keys(results[0]).map((key) => {
  const value = median(results.map((result) => result[key]));
  return [key, key.endsWith('KB') ? kb(value) : Math.round(value)];
});
console.log(
  JSON.stringify(
    { url: `${base}${route}`, runs, viewport, ...Object.fromEntries(medians) },
    null,
    2,
  ),
);
