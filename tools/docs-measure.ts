// A docs page with many story frames. Usage: node tools/docs-measure.ts <base> [route=/docs/example-swatch--docs] [--runs 5]
// Reports: when the article is visible, when the stories in view are painted, how many frames were
// loaded at that point, and the JavaScript heap before and after every frame is loaded.
import { chromium } from 'playwright-core';

/** What this script keeps on a story page: when its story was painted. */
declare const window: Window & typeof globalThis & { __painted?: number };

const [base, route = '/docs/example-swatch--docs'] = process.argv
  .slice(2)
  .filter((arg) => !arg.startsWith('--') && !/^\d+$/.test(arg));
const runs = Number(
  process.argv.includes('--runs') ? process.argv[process.argv.indexOf('--runs') + 1] : 5,
);
const median = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-precise-memory-info'],
});
const results = [];

for (let i = 0; i < runs; i++) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    if (window === window.top) return;
    const attach = () => {
      const check = () => {
        if (
          window.__painted ||
          !((document.getElementById('turbobook-root')?.childElementCount ?? 0) > 0)
        )
          return false;
        requestAnimationFrame(() =>
          setTimeout(() => (window.__painted = performance.timeOrigin + performance.now()), 0),
        );
        return true;
      };
      if (check()) return;
      const observer = new MutationObserver(() => check() && observer.disconnect());
      observer.observe(document, { childList: true, subtree: true });
    };
    attach();
    window.addEventListener('DOMContentLoaded', attach, true);
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    // Chrome's own, and not in the standard.
    return page.evaluate(
      () =>
        (performance as Performance & { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize,
    );
  };
  await page.goto(`${base}${route}`, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const read = () =>
    page.evaluate(() => {
      const frames = [...document.querySelectorAll<HTMLIFrameElement>('iframe[data-story-frame]')];
      const painted = frames.map((frame) => {
        try {
          const painted = (frame.contentWindow as typeof window).__painted;
          return painted ? painted - performance.timeOrigin : null;
        } catch {
          return null;
        }
      });
      const inView = frames.map(
        (frame) =>
          frame.getBoundingClientRect().top < innerHeight &&
          frame.getBoundingClientRect().bottom > 0,
      );
      return {
        frames: frames.length,
        inView: inView.filter(Boolean).length,
        loaded: painted.filter((at) => at !== null).length,
        inViewPainted: Math.round(
          Math.max(...painted.filter((at, index) => inView[index] && at !== null).map(Number)),
        ),
        articleVisible: Math.round(
          performance
            .getEntriesByType('paint')
            .find((paint) => paint.name === 'first-contentful-paint')?.startTime ?? NaN,
        ),
        headings: document.querySelectorAll('[data-testid=docs] h3').length,
      };
    });
  const atLoad = await read();
  const heapAtLoad = await heap();
  // Scroll to the end, so every frame loads.
  const scroller = page.getByTestId('docs');
  for (let step = 0; step < 40; step++) {
    await scroller.evaluate((element) => element.scrollBy(0, 600));
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(1000);
  const atEnd = await read();
  const heapAtEnd = await heap();
  results.push({
    ...atLoad,
    loadedAtEnd: atEnd.loaded,
    heapAtLoadMB: heapAtLoad / 1e6,
    heapAtEndMB: heapAtEnd / 1e6,
  });
  await context.close();
}
const first = results[0];
const round = (value: number) => Math.round(value * 10) / 10;
console.log(
  JSON.stringify({
    url: `${base}${route}`,
    runs,
    storyFrames: first.frames,
    framesInView: first.inView,
    framesLoadedOnLoad: first.loaded,
    articleVisibleMs: median(results.map((result) => result.articleVisible)),
    storiesInViewPaintedMs: median(results.map((result) => result.inViewPainted)),
    heapOnLoadMB: round(median(results.map((result) => result.heapAtLoadMB))),
    heapWithAllFramesMB: round(median(results.map((result) => result.heapAtEndMB))),
    heapPerFrameMB: round(
      median(
        results.map(
          (result) =>
            (result.heapAtEndMB - result.heapAtLoadMB) /
            Math.max(1, result.loadedAtEnd - result.loaded),
        ),
      ),
    ),
    framesLoadedAtEnd: first.loadedAtEnd,
  }),
);
await browser.close();
