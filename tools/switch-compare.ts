// How long a story switch takes, measured the same way on Turbobook and on the real Storybook.
// Usage: pnpm node tools/switch-compare.ts <base> [--rounds 5]
//   pnpm node tools/switch-compare.ts http://localhost:6701     Turbobook, a static build
//   pnpm node tools/switch-compare.ts http://localhost:6744     the real Storybook (`pnpm --dir real build`, served by tools/serve.ts)
//
// From the click on a story in the sidebar until the story's frame has painted that story. It
// knows nothing of either protocol: it clicks the sidebar's link and watches the DOM of the frame.
// The four stories are the Button's, which both sides have: each shows a button with other classes.
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const base = (args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6701').replace(
  /\/$/,
  '',
);
const rounds = Number(args.includes('--rounds') ? args[args.indexOf('--rounds') + 1] : 5);
/** A story, and the classes its button has that the story before it does not. */
const stories: [storyId: string, classes: string[]][] = [
  ['example-button--secondary', ['storybook-button--secondary', 'storybook-button--medium']],
  ['example-button--large', ['storybook-button--large']],
  ['example-button--small', ['storybook-button--small']],
  ['example-button--primary', ['storybook-button--primary']],
];

type Watched = Window & { switched?: Promise<number> };

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${base}/`);
// The real Storybook has `?path=`; Turbobook has a path. Either way the front page leads to a story.
await page.waitForFunction(() =>
  document.querySelector('#storybook-preview-iframe, iframe[data-story-frame]'),
);
const real = await page.evaluate(() =>
  Boolean(document.querySelector('#storybook-preview-iframe')),
);
await page.goto(
  real
    ? `${base}/?path=/story/example-button--primary`
    : `${base}/story/example-button--primary/controls`,
);
const frame = real ? '#storybook-preview-iframe' : 'iframe[data-story-frame]';
const root = real ? '#storybook-root' : '#turbobook-root';
await page.frameLocator(frame).locator('.storybook-button--primary').waitFor();
await page.waitForTimeout(1000);

const times: number[] = [];
for (let round = 0; round < rounds; round++) {
  for (const [storyId, classes] of stories) {
    // The clock starts when the pointer goes down on the row, and the click is a real one.
    await page.evaluate(
      ({ classes, frame, root }) => {
        (window as Watched).switched = new Promise<number>((resolve) => {
          const element = document.querySelector<HTMLIFrameElement>(frame)!;
          const shown = () => {
            const button = element.contentDocument?.querySelector(`${root} button`);
            return Boolean(button && classes.every((name) => button.classList.contains(name)));
          };
          let watched: Document | undefined;
          let done = false;
          let started = 0;
          const check = (): void => {
            if (done) return;
            // A switch that loads a fresh document has another document to watch.
            if (element.contentDocument && element.contentDocument !== watched) {
              watched = element.contentDocument;
              new MutationObserver(check).observe(watched, {
                childList: true,
                subtree: true,
                attributes: true,
              });
            }
            if (!shown()) return void setTimeout(check, 4);
            done = true;
            // One frame of the story's own window later, it is on the screen.
            element.contentWindow!.requestAnimationFrame(() =>
              setTimeout(() => resolve(performance.now() - started)),
            );
          };
          addEventListener('pointerdown', () => ((started = performance.now()), check()), {
            capture: true,
            once: true,
          });
        });
      },
      { classes, frame, root },
    );
    await page
      .locator(`[data-item-id="${storyId}"], a.turbobook-row[href*="/story/${storyId}/"]`)
      .first()
      .click();
    times.push(await page.evaluate(() => (window as Watched).switched!));
    await page.waitForTimeout(300);
  }
}
await browser.close();

const sorted = [...times].sort((a, b) => a - b);
const at = (share: number) =>
  Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]!);
console.log(
  JSON.stringify({
    base,
    which: real ? 'storybook' : 'turbobook',
    switches: times.length,
    medianMs: at(0.5),
    p90Ms: at(0.9),
    minMs: at(0),
    maxMs: Math.round(sorted.at(-1)!),
  }),
);
