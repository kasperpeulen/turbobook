// What a run of a story costs, on a static build: the JavaScript a story page loads, when the story
// is on the screen, when its run is over, and how long the server's own browser takes for every story.
// Usage: node tools/run-cost.ts <static dir> [--stories id,id,…] [--times 9] [--concurrency 8,1] [--same-as <other static dir>] [--out file.json]
//   --same-as   the server's browser runs only the stories the other build has too, so two builds are compared over the same stories
//
// It serves the folder itself, to a browser that has no cache, and prints JSON. Run it on two builds
// to compare them: the checks of a piece say what should hold, this says what it costs. Where the
// build has the accessibility addon it also says what the check itself takes, on these stories and
// on a page with thousands of elements.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { chromium } from 'playwright-core';

import type { A11yResult } from '../packages/addon-a11y/src/report.ts';
import { createCollector } from '../packages/turbobook/plugin/collector.ts';
import type { CoreFact, Heard } from './heard.ts';

type Said = Heard<CoreFact | A11yResult>;
/** What this script keeps on a story page: when each thing was first said, what was said, and the function that takes the time of a check. */
declare const window: Window &
  typeof globalThis & {
    __at: Record<string, number>;
    __heard: Said[];
    __checked(ms: number, first: boolean): void;
  };

const args = process.argv.slice(2);
const option = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const dir = path.resolve(args[0] ?? 'host/turbobook-static');
const times = Number(option('--times') ?? 9);
const stories = (
  option('--stories') ??
  'example-button--primary,fixture-deep-deeper-deepest-counter--default,fixture-subscribe--subscribes,example-page--logged-out'
).split(',');
const origin = 'http://turbobook.localhost';
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};
const file = async (pathname: string) => {
  const found = path.join(dir, pathname, path.extname(pathname) ? '' : 'index.html');
  return readFile(found).then(
    (body) => ({ body, contentType: TYPES[path.extname(found)] ?? 'application/octet-stream' }),
    () => undefined,
  );
};
const median = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
type Sizes = { stories: number; medianKb: number; averageKb: number; maxKb: number };
const out: {
  dir: string;
  times: number;
  pages: Record<
    string,
    {
      scripts: number;
      gzipKb: number;
      firstPaintMs?: number;
      renderedMs?: number;
      overMs?: number;
      checkedMs?: number;
    }
  >;
  check?: {
    stories: number;
    ms: { min: number; median: number; max?: number };
    large: { elements: number; checkMs: number; factKb: number }[];
  };
  collector?: {
    stories: number;
    concurrency: number;
    ms: number;
    rounds: number[];
    perStoryMs: number;
    facts: Record<string, Sizes>;
  }[];
  buildReport?: unknown;
} = { dir, times, pages: {} };

// ───────────── A story page, as a person's browser loads it the first time ─────────────
const browser = await chromium.launch({ channel: 'chrome' });
for (const storyId of stories) {
  const samples: (Record<string, number | undefined> & { scripts: number; gzip: number })[] = [];
  for (let i = 0; i < times; i++) {
    const context = await browser.newContext({ viewport: { width: 958, height: 800 } });
    const scripts: number[] = [];
    await context.route(`${origin}/**`, async (route) => {
      const found = await file(decodeURIComponent(new URL(route.request().url()).pathname));
      if (found && path.extname(new URL(route.request().url()).pathname) === '.js')
        scripts.push(gzipSync(found.body).length);
      await route.fulfill(found ?? { status: 404, body: 'Not found' });
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__at = {};
      window.addEventListener('message', (event: MessageEvent<Said | null>) => {
        const { kind, value } = event.data ?? {};
        if (event.data?.turbobook !== 2 || event.data.type !== 'report') return;
        const name = (kind === 'core/render' ? value?.phase : kind)!;
        // The first time a phase is said, and the last time anything else is.
        if (kind !== 'core/render' || !(name in window.__at)) window.__at[name] = performance.now();
      });
    });
    await page.goto(`${origin}/preview/${storyId}/`);
    await page.waitForFunction(() => 'played' in window.__at || 'failed' in window.__at);
    await page.waitForTimeout(300);
    const at = await page.evaluate(() => ({
      ...window.__at,
      paint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
    }));
    samples.push({
      ...at,
      scripts: scripts.length,
      gzip: scripts.reduce((sum, bytes) => sum + bytes, 0),
    });
    await context.close();
  }
  const ms = (key: string) =>
    samples.some((sample) => sample[key] === undefined)
      ? undefined
      : Math.round(median(samples.map((sample) => sample[key]!)));
  out.pages[storyId] = {
    scripts: samples[0].scripts,
    gzipKb: Math.round(samples[0].gzip / 102.4) / 10,
    // From the start of the navigation, the median of the runs.
    firstPaintMs: ms('paint'),
    renderedMs: ms('rendered'),
    overMs: ms('played') ?? ms('failed'),
    ...(samples[0]['a11y/result'] !== undefined && { checkedMs: ms('a11y/result') }),
  };
}

// ───────────── The accessibility check itself, in a page that has axe already ─────────────
const everyStory = readdirSync(path.join(dir, 'preview'));
{
  const context = await browser.newContext({ viewport: { width: 958, height: 800 } });
  await context.route(`${origin}/**`, async (route) =>
    route.fulfill(
      (await file(decodeURIComponent(new URL(route.request().url()).pathname))) ?? {
        status: 404,
        body: 'Not found',
      },
    ),
  );
  const page = await context.newPage();
  const checks: { ms: number; first: boolean }[] = [];
  await page.exposeFunction('__checked', (ms: number, first: boolean) =>
    checks.push({ ms, first }),
  );
  await page.addInitScript(() => {
    window.__heard = [];
    addEventListener(
      'message',
      (event: MessageEvent<Said | null>) =>
        event.data?.turbobook === 2 && window.__heard.push(event.data),
    );
    // axe puts itself on the window, and gets its `run` after that. Each run is timed; the first of a document is told apart.
    type AxeRun = (...args: unknown[]) => Promise<unknown>;
    let axe: object | undefined;
    let runs = 0;
    Object.defineProperty(window, 'axe', {
      configurable: true,
      get: () => axe,
      set(value: object) {
        axe = value;
        let run: AxeRun | undefined;
        const timed: AxeRun = async (...args) => {
          const started = performance.now();
          try {
            return await run!.apply(value, args);
          } finally {
            window.__checked(performance.now() - started, runs++ === 0);
          }
        };
        Object.defineProperty(value, 'run', {
          configurable: true,
          get: () => run && timed,
          set: (next: AxeRun) => (run = next),
        });
      },
    });
  });
  const over = () =>
    window.__heard.some(
      (message) => message.value?.phase === 'played' || message.value?.phase === 'failed',
    );
  const show = async (url: string) => {
    await page.evaluate(
      (url) => (
        (window.__heard.length = 0),
        void window.navigation
          .navigate(url, { history: 'replace', info: { turbobook: 2 } })
          .finished?.catch(() => {})
      ),
      url,
    );
    await page.waitForFunction(over, null, { timeout: 15_000 }).catch(() => {});
  };
  await page.goto(`${origin}/preview/${everyStory[0]}/`);
  await page.waitForFunction(over);
  if (checks.length > 0) {
    // Every story after the other, in the one page: as when someone walks through the sidebar.
    for (const storyId of everyStory.slice(1)) await show(`/preview/${storyId}/`);
    const warm = checks
      .filter((check) => !check.first)
      .map((check) => Math.round(check.ms))
      .toSorted((a, b) => a - b);
    out.check = {
      stories: warm.length,
      ms: { min: warm[0], median: median(warm), max: warm.at(-1) },
      large: [],
    };
    // A page with thousands of elements: rows of a table next to a story, which then runs again.
    for (const rows of [500, 2000]) {
      await page.goto(`${origin}/preview/example-button--primary/`);
      await page.waitForFunction(over);
      checks.length = 0;
      const elements = await page.evaluate((rows) => {
        const table = document.body.appendChild(document.createElement('table'));
        table.innerHTML = Array.from(
          { length: rows },
          (_, i) =>
            `<tr><td>${i}</td><td>Row ${i}</td><td>ada@example.com</td><td>Amsterdam</td><td>active</td></tr>`,
        ).join('');
        window.__heard.length = 0;
        void window.navigation.reload({ info: { turbobook: 2 } }).finished?.catch(() => {});
        return document.body.querySelectorAll('*').length;
      }, rows);
      await page.waitForFunction(over, null, { timeout: 60_000 });
      const fact = await page.evaluate(
        () =>
          JSON.stringify(
            window.__heard.find((message) => message.kind === 'a11y/result')?.value ?? null,
          ).length,
      );
      out.check!.large.push({
        elements,
        checkMs: Math.round(checks.at(-1)?.ms ?? 0),
        factKb: Math.round(fact / 102.4) / 10,
      });
    }
  }
  await context.close();
}
await browser.close();

// ───────────── Every story, as the server's own browser runs them ─────────────
// Eight at a time is what a build does. One at a time is the sum of what the stories take.
const sameAs = option('--same-as');
const other = sameAs && new Set(readdirSync(path.join(path.resolve(sameAs), 'preview')));
const all = everyStory.filter((storyId) => !other || other.has(storyId));
const collected: NonNullable<typeof out.collector> = (out.collector = []);
for (const concurrency of (option('--concurrency') ?? '8,1').split(',').map(Number)) {
  const rounds: number[] = [];
  let kinds: Record<string, number[]> = {};
  for (let i = 0; i < Math.min(times, 5); i++) {
    const collector = createCollector({
      url: (storyId) => `${origin}/preview/${storyId}/`,
      serve: { origin, file },
      concurrency,
    });
    // The browser starts with the first run. That is not what a story costs.
    await collector.run(all[0]);
    const started = performance.now();
    const facts = await Promise.all(all.map((storyId) => collector.run(storyId)));
    rounds.push(Math.round(performance.now() - started));
    kinds = {};
    // `null` is a collector without a browser: there is nothing to measure then, and this throws.
    for (const fact of facts.flat())
      (kinds[fact!.kind] ??= []).push(JSON.stringify(fact!.value).length);
    await collector.close();
  }
  // What the server keeps of each kind: how many stories said it, and how large it is.
  const kb = (bytes: number) => Math.round(bytes / 102.4) / 10;
  const facts = Object.fromEntries(
    Object.entries(kinds).map(([kind, sizes]) => [
      kind,
      {
        stories: sizes.length,
        medianKb: kb(median(sizes)),
        averageKb: kb(sizes.reduce((sum, size) => sum + size, 0) / sizes.length),
        maxKb: kb(Math.max(...sizes)),
      },
    ]),
  );
  collected.push({
    stories: all.length,
    concurrency,
    ms: median(rounds),
    rounds,
    perStoryMs: Math.round((median(rounds) / all.length) * 10) / 10,
    facts,
  });
}
out.buildReport = JSON.parse(readFileSync(path.join(dir, 'build-report.json'), 'utf8')).timingsMs;

const outFile = option('--out');
if (outFile) writeFileSync(outFile, `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify(out, null, 2));
