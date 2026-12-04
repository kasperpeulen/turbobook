// A link to a story with a panel open that is not the first one: when is the first paint, when is
// that panel shown, and when is the story painted? A dev server renders the panel the URL names.
// A static page has the first panel, and opens the one in its query when it has come to life.
// Usage: node tools/panel-link.ts <url> <test id of the panel> [--runs 9] [--cpu 4]
//   e.g. node tools/panel-link.ts 'http://localhost:6701/story/example-button--primary?panel=actions' actions
// Prints JSON: medians in milliseconds from the start of the navigation, with a cold cache per run.
import { chromium } from 'playwright-core';

/** What this script keeps in every window: when the panel was in the page, and when the story was painted. */
declare const window: Window & typeof globalThis & { __at: { panel?: number; story?: number } };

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
/** The middle one of the values a run had. `undefined` when no run had one. */
const median = (values: (number | undefined)[]) => {
  const had = values.filter((value) => value !== undefined).toSorted((a, b) => a - b);
  return had[Math.floor(had.length / 2)];
};

// What the server sends for this URL, before any script runs.
const panelInFirstHtml = (await (await fetch(url)).text()).includes(`data-testid="${panel}"`);

const browser = await chromium.launch({ channel: 'chrome' });
const results: { firstPaint?: number; panel?: number; story?: number }[] = [];
for (let run = 0; run < runs; run++) {
  // A new context has an empty cache.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript((testId) => {
    const at = (window.__at = {} as typeof window.__at);
    const now = () => performance.timeOrigin + performance.now();
    /** Notes when `found()` first holds, a frame later. */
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
    if (window === window.top)
      watch(
        () => document.querySelector(`[data-testid="${testId}"]`),
        () => (at.panel ??= now()),
      );
    else
      watch(
        () => document.querySelector('#turbobook-root')?.childElementCount,
        () => (at.story ??= now()),
      );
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
  const firstPaint = top.firstPaint === undefined ? undefined : Math.round(top.firstPaint);
  // A panel in the first HTML is there before anything is painted: it is shown with the first paint.
  const inPage = since(top.panel);
  results.push({
    firstPaint,
    panel: inPage === undefined ? undefined : Math.max(inPage, firstPaint ?? 0),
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
    panelInFirstHtml,
    medianMs: {
      firstPaint: median(results.map((result) => result.firstPaint)),
      panelShown: median(results.map((result) => result.panel)),
      storyPainted: median(results.map((result) => result.story)),
    },
    panelShownAll: results.map((result) => result.panel),
  }),
);
