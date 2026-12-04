// A link to a story with a panel open that is not the first one: when is the first paint, when is
// that panel on screen, and when is the story painted? A dev server renders the panel the URL
// names. A static page has the first panel, and opens the one in its query when it has come to life.
// Usage: node tools/panel-link.ts <url> <test id of the panel> [--runs 9] [--cpu 4]
//   e.g. node tools/panel-link.ts 'http://localhost:6701/story/example-button--primary?panel=actions' actions
// Prints JSON: medians in milliseconds from the start of the navigation, with a cold cache per run.
import { chromium } from 'playwright-core';

/** What this script keeps in every window: when the panel was first on screen, and when the story was painted. */
declare const window: Window &
  typeof globalThis & { __at: { panel?: number; inFirstHtml?: boolean; story?: number } };

const args = process.argv.slice(2);
const [url, panel] = args;
if (!url || !panel)
  throw new Error(
    'Usage: node tools/panel-link.ts <url> <test id of the panel> [--runs 9] [--cpu 4]',
  );
const option = (name: string, fallback: number) =>
  args.includes(`--${name}`) ? Number(args[args.indexOf(`--${name}`) + 1]) : fallback;
const runs = option('runs', 9);
const cpu = option('cpu', 1);
const median = (values: (number | undefined)[]) =>
  values.filter((value) => value !== undefined).toSorted((a, b) => a - b)[
    Math.floor(values.length / 2)
  ];

const browser = await chromium.launch({ channel: 'chrome' });
const results: {
  firstPaint?: number;
  panel?: number;
  panelInFirstHtml?: boolean;
  story?: number;
}[] = [];
for (let run = 0; run < runs; run++) {
  // A new context has an empty cache.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript((testId) => {
    const at = (window.__at = {} as typeof window.__at);
    const now = () => performance.timeOrigin + performance.now();
    /** Notes when `found()` first holds, one frame later: when it is painted. */
    const watch = (found: () => unknown, note: () => void) => {
      const look = () => Boolean(found()) && (requestAnimationFrame(() => setTimeout(note)), true);
      const attach = () => {
        if (look()) return;
        const observer = new MutationObserver(() => look() && observer.disconnect());
        observer.observe(document, { childList: true, subtree: true });
      };
      attach();
      // A frame's window is the one of its empty first document, reused.
      window.addEventListener('DOMContentLoaded', attach, { capture: true, once: true });
    };
    if (window === window.top) {
      watch(
        () => document.querySelector(`[data-testid="${testId}"]`),
        () => (at.panel ??= now()),
      );
      // Was it there when the document had been parsed, before any module ran?
      window.addEventListener(
        'DOMContentLoaded',
        () => (at.inFirstHtml = document.querySelector(`[data-testid="${testId}"]`) !== null),
        { once: true },
      );
    } else {
      watch(
        () => document.querySelector('#turbobook-root')?.childElementCount,
        () => (at.story ??= now()),
      );
    }
  }, panel);
  const page = await context.newPage();
  if (cpu > 1)
    await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: cpu });
  await page.goto(url, { waitUntil: 'load' });
  await page.getByTestId(panel).waitFor();
  await page
    .frameLocator('iframe[data-story-frame]')
    .locator('#turbobook-root > *')
    .first()
    .waitFor();
  await page.waitForTimeout(300);
  const top = await page.evaluate(() => ({
    origin: performance.timeOrigin,
    firstPaint: performance
      .getEntriesByType('paint')
      .find((paint) => paint.name === 'first-contentful-paint')?.startTime,
    ...window.__at,
  }));
  const story = await page.frames()[1]?.evaluate(() => window.__at?.story);
  const since = (time: number | undefined) =>
    time === undefined ? undefined : Math.round(time - top.origin);
  results.push({
    firstPaint: top.firstPaint === undefined ? undefined : Math.round(top.firstPaint),
    panel: since(top.panel),
    panelInFirstHtml: top.inFirstHtml,
    story: since(story),
  });
  await context.close();
}
await browser.close();

console.log(
  JSON.stringify({
    url,
    panel,
    cpu,
    runs,
    panelInFirstHtml: results.every((result) => result.panelInFirstHtml),
    medianMs: {
      firstPaint: median(results.map((result) => result.firstPaint)),
      panelOnScreen: median(results.map((result) => result.panel)),
      storyPainted: median(results.map((result) => result.story)),
    },
    panelOnScreenAll: results.map((result) => result.panel),
  }),
);
