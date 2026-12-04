// What a run of a story costs, on a static build: the JavaScript a story page loads, when the story
// is on the screen, when its run is over, and how long the server's own browser takes for every story.
// Usage: node tools/run-cost.mjs <static dir> [--stories id,id,…] [--times 9] [--concurrency 8,1] [--out file.json]
//
// It serves the folder itself, to a browser that has no cache, and prints JSON. Run it on two builds
// to compare them: the checks of a piece say what should hold, this says what it costs.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright-core';

import { createCollector } from '../packages/sb/plugin/collector.ts';

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const dir = path.resolve(args[0] ?? 'host/storybook-static');
const times = Number(option('--times') ?? 9);
const stories = (option('--stories') ?? 'example-button--primary,fixture-deep-deeper-deepest-counter--default,fixture-subscribe--subscribes,example-page--logged-out').split(',');
const origin = 'http://storybook.localhost';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const file = async (pathname) => {
  const found = path.join(dir, pathname, path.extname(pathname) ? '' : 'index.html');
  return readFile(found).then((body) => ({ body, contentType: TYPES[path.extname(found)] ?? 'application/octet-stream' }), () => undefined);
};
const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
const out = { dir, times };

// ───────────── A story page, as a person's browser loads it the first time ─────────────
const browser = await chromium.launch({ channel: 'chrome' });
out.pages = {};
for (const storyId of stories) {
  const samples = [];
  for (let i = 0; i < times; i++) {
    const context = await browser.newContext({ viewport: { width: 958, height: 800 } });
    const scripts = [];
    await context.route(`${origin}/**`, async (route) => {
      const found = await file(decodeURIComponent(new URL(route.request().url()).pathname));
      if (found && path.extname(new URL(route.request().url()).pathname) === '.js') scripts.push(gzipSync(found.body).length);
      await route.fulfill(found ?? { status: 404, body: 'Not found' });
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__at = {};
      window.addEventListener('message', (event) => {
        const { kind, value } = event.data ?? {};
        if (event.data?.sb !== 2 || event.data.type !== 'report') return;
        const name = kind === 'core/render' ? value.phase : kind;
        // The first time a phase is said, and the last time anything else is.
        if (kind !== 'core/render' || !(name in window.__at)) window.__at[name] = performance.now();
      });
    });
    await page.goto(`${origin}/preview/${storyId}/`);
    await page.waitForFunction(() => 'played' in window.__at || 'failed' in window.__at);
    await page.waitForTimeout(300);
    const at = await page.evaluate(() => ({ ...window.__at, paint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime }));
    samples.push({ ...at, scripts: scripts.length, gzip: scripts.reduce((sum, bytes) => sum + bytes, 0) });
    await context.close();
  }
  const ms = (key) => (samples.some((sample) => sample[key] === undefined) ? undefined : Math.round(median(samples.map((sample) => sample[key]))));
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
await browser.close();

// ───────────── Every story, as the server's own browser runs them ─────────────
// Eight at a time is what a build does. One at a time is the sum of what the stories take.
const all = readdirSync(path.join(dir, 'preview'));
out.collector = [];
for (const concurrency of (option('--concurrency') ?? '8,1').split(',').map(Number)) {
  const rounds = [];
  let kinds = {};
  for (let i = 0; i < Math.min(times, 5); i++) {
    const collector = createCollector({ url: (storyId) => `${origin}/preview/${storyId}/`, serve: { origin, file }, concurrency });
    // The browser starts with the first run. That is not what a story costs.
    await collector.run(all[0]);
    const started = performance.now();
    const facts = await Promise.all(all.map((storyId) => collector.run(storyId)));
    rounds.push(Math.round(performance.now() - started));
    kinds = {};
    for (const fact of facts.flat()) kinds[fact.kind] = (kinds[fact.kind] ?? 0) + 1;
    await collector.close();
  }
  out.collector.push({ stories: all.length, concurrency, ms: median(rounds), rounds, perStoryMs: Math.round((median(rounds) / all.length) * 10) / 10, facts: kinds });
}
out.buildReport = JSON.parse(readFileSync(path.join(dir, 'build-report.json'), 'utf8')).timingsMs;

if (option('--out')) writeFileSync(option('--out'), `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify(out, null, 2));
