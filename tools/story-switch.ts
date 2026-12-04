// How long a story switch takes, as the user of the manager meets it.
// Usage: node tools/story-switch.ts [base] [--no-navigation] [--rounds 5] [--docs]
//
// `--docs` measures a docs page instead: from one page with four story frames to another and back,
// until every frame that was alive shows its next story. The frames are a pool: they stay.
//
// From the click on a story in the sidebar until its story page reports it rendered, and until the
// manager has painted once more after that. `--no-navigation` takes the Navigation API away from
// the story page, so every switch is a fresh document: the fallback, and what a switch cost before.
import { chromium } from 'playwright-core';

import type { RenderFact } from '../packages/turbobook/src/shared/contracts.ts';
import type { Heard } from './heard.ts';

/** What this script keeps in the manager's page: when a story page said a phase of its run, and when the manager painted after `rendered`. */
type Entry = { storyId: string; phase?: RenderFact['phase']; at: number; painted?: number };
declare const window: Window & typeof globalThis & { __heard: Entry[] };

const args = process.argv.slice(2);
const base = args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6700/__turbobook';
const noNavigation = args.includes('--no-navigation');
const rounds = Number(args.includes('--rounds') ? args[args.indexOf('--rounds') + 1] : 5);
const stories = [
  'example-button--secondary',
  'example-button--large',
  'example-button--small',
  'example-button--primary',
];

const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
if (noNavigation)
  await context.addInitScript(() =>
    Object.defineProperty(window, 'navigation', { value: undefined }),
  );
await context.addInitScript(() => {
  if (window !== window.top) return;
  window.__heard = [];
  window.addEventListener('message', (event: MessageEvent<Heard | null>) => {
    if (event.data?.turbobook !== 2 || event.data.kind !== 'core/render') return;
    const entry: Entry = {
      storyId: event.data.storyId,
      phase: event.data.value?.phase,
      at: performance.now(),
    };
    window.__heard.push(entry);
    // After the next frame of the manager, which is drawn together with the frame of the story page.
    if (entry.phase === 'rendered')
      requestAnimationFrame(() => setTimeout(() => (entry.painted = performance.now())));
  });
});
const page = await context.newPage();
await page.goto(`${base}/story/example-button--primary/controls`);
await page
  .frameLocator('iframe[data-story-frame]')
  .getByRole('button', { name: 'Button' })
  .waitFor();
await page.waitForTimeout(500);

if (args.includes('--docs')) {
  const pages = ['example-header--docs', 'example-button--docs'];
  await page.goto(`${base}/docs/example-button--docs`);
  await page.waitForFunction(() =>
    [...document.querySelectorAll<HTMLIFrameElement>('iframe[data-story-frame]')].every((frame) =>
      frame.contentDocument?.querySelector('#turbobook-root button'),
    ),
  );
  await page.waitForTimeout(500);
  const times: { ms: number; frames: number }[] = [];
  for (let round = 0; round < rounds * 2; round++) {
    times.push(
      await page.evaluate(
        async (docsId) => {
          window.__heard.length = 0;
          const started = performance.now();
          void window.__turbobookRouter.navigate({ to: `/docs/${docsId}` });
          // Every frame of the new page that had a page alive in it has shown its story.
          await new Promise<void>((resolve) => {
            const poll = () => {
              const frames = [
                ...document.querySelectorAll<HTMLIFrameElement>('iframe[data-story-frame]'),
              ].filter((frame) => frame.contentWindow!.location.href !== 'about:blank');
              const done =
                location.pathname.endsWith(docsId) &&
                frames.length > 0 &&
                frames.every((frame) =>
                  window.__heard.some(
                    (entry) => entry.storyId === frame.dataset.storyFrame && entry.painted,
                  ),
                );
              if (done) resolve();
              else setTimeout(poll, 1);
            };
            poll();
          });
          return {
            ms: performance.now() - started,
            frames: document.querySelectorAll('iframe[data-story-frame]').length,
          };
        },
        pages[round % 2],
      ),
    );
    await page.waitForTimeout(200);
  }
  const sorted = times.map((time) => time.ms).toSorted((a, b) => a - b);
  console.log(
    JSON.stringify(
      {
        base,
        mode: noNavigation ? 'fresh document for every frame' : 'in place',
        docsPageSwitches: times.length,
        framesPerPage: times[0].frames,
        medianMs: Math.round(sorted[Math.floor(sorted.length / 2)]),
        slowestMs: Math.round(sorted.at(-1)!),
      },
      null,
      2,
    ),
  );
  await browser.close();
  process.exit(0);
}

const samples: {
  round: number;
  storyId: string;
  toLoading: number;
  toRendered: number;
  toPainted: number;
}[] = [];
for (let round = 0; round < rounds; round++) {
  for (const storyId of stories) {
    const sample = await page.evaluate(async (storyId) => {
      const link = [
        ...document.querySelectorAll<HTMLAnchorElement>('[data-testid="sidebar"] a'),
      ].find((a) => a.getAttribute('href')!.includes(`/story/${storyId}`))!;
      window.__heard.length = 0;
      const clicked = performance.now();
      link.click();
      const find = (phase: Entry['phase']) =>
        window.__heard.find((entry) => entry.storyId === storyId && entry.phase === phase);
      await new Promise<void>((resolve) => {
        const poll = () => (find('rendered')?.painted ? resolve() : setTimeout(poll, 1));
        poll();
      });
      return {
        toLoading: find('loading')!.at - clicked,
        toRendered: find('rendered')!.at - clicked,
        toPainted: find('rendered')!.painted! - clicked,
      };
    }, storyId);
    samples.push({ round, storyId, ...sample });
    await page.waitForTimeout(150);
  }
}
const median = (values: number[]) =>
  Math.round(values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] * 10) / 10;
const summary = (list: typeof samples) => ({
  switches: list.length,
  clickToRunStartMs: median(list.map((s) => s.toLoading)),
  clickToRenderedMs: median(list.map((s) => s.toRendered)),
  clickToPaintedMs: median(list.map((s) => s.toPainted)),
  slowestMs: Math.round(Math.max(...list.map((s) => s.toPainted))),
});
console.log(
  JSON.stringify(
    {
      base,
      mode: noNavigation ? 'fresh document for every switch' : 'in place',
      // The first round imports each story's entry for the first time. In place, later rounds have it.
      firstVisit: summary(samples.filter((sample) => sample.round === 0)),
      laterVisits: summary(samples.filter((sample) => sample.round > 0)),
    },
    null,
    2,
  ),
);
await browser.close();
