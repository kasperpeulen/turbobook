// Do a page and its frames share one budget of navigations? The real case, measured:
// the top page writes its own URL with `history.replaceState` every 125 ms, while its story frames
// each get a marked `navigation.navigate` every 66 ms, for 15 seconds. With one frame, then three.
// Usage: node tools/navigation-budget.ts [base] [--browser chrome|webkit] [--seconds 15] [--frame-gap 66] [--top-gap 125]
import { chromium, webkit } from 'playwright-core';

const args = process.argv.slice(2);
const option = (name: string, fallback: string) =>
  args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const base = args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6700/__turbobook';
const browserName = option('--browser', 'chrome');
const seconds = Number(option('--seconds', '15'));
const frameGap = Number(option('--frame-gap', '66'));
const topGap = Number(option('--top-gap', '125'));
// A user's Chrome has its protection against a flood of navigations on. Playwright switches it off by default.
const browser = await (browserName === 'webkit'
  ? webkit.launch()
  : chromium.launch({
      channel: 'chrome',
      ignoreDefaultArgs: ['--disable-ipc-flooding-protection'],
    }));
const prefix = new URL(base).pathname.replace(/\/$/, '');
const out = {
  browser: `${browserName} ${browser.version()}`,
  seconds,
  frameGapMs: frameGap,
  topGapMs: topGap,
  runs: [] as object[],
};

async function run(frames: number, label: string, { top = true } = {}) {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Any page of the same origin serves as the top page: this one is the 404 of a story that is not there.
  await page.goto(`${base}/preview/none/`);
  const result = await page.evaluate(
    async ({ frames, seconds, frameGap, topGap, prefix, top }) => {
      const story = (i: number) =>
        `${prefix}/preview/fixture-greeting--default/?args=${encodeURIComponent(JSON.stringify({ name: `value ${i}` }))}`;
      const elements = await Promise.all(
        Array.from(
          { length: frames },
          () =>
            new Promise<HTMLIFrameElement>((resolve) => {
              const frame = Object.assign(document.createElement('iframe'), {
                src: story(0),
                width: 300,
                height: 200,
              });
              frame.onload = () => resolve(frame);
              document.body.append(frame);
            }),
        ),
      );
      const shows = (frame: HTMLIFrameElement) =>
        frame.contentDocument!.querySelector('#turbobook-root p')?.textContent;
      await new Promise<void>((resolve) => {
        const poll = () =>
          elements.every((frame) => shows(frame) === 'Hi, value 0!')
            ? resolve()
            : setTimeout(poll, 20);
        poll();
      });
      const counts: Record<
        'topWrites' | 'topThrew' | 'frameNavigations' | 'frameThrew' | 'frameRejected',
        number
      > &
        Partial<Record<'topFirstError' | 'frameFirstError' | 'frameFirstRejection', string>> = {
        topWrites: 0,
        topThrew: 0,
        topFirstError: undefined,
        frameNavigations: 0,
        frameThrew: 0,
        frameFirstError: undefined,
        frameRejected: 0,
        frameFirstRejection: undefined,
      };
      // How many states every frame showed.
      const shown = elements.map((frame) => {
        const seen = new Set<string | null | undefined>();
        new (frame.contentWindow as Window & typeof globalThis).MutationObserver(() =>
          seen.add(shows(frame)),
        ).observe(frame.contentDocument!.getElementById('turbobook-root')!, {
          subtree: true,
          characterData: true,
          childList: true,
        });
        return seen;
      });
      let i = 0;
      let n = 0;
      const frameTimer = setInterval(() => {
        i++;
        for (const frame of elements) {
          counts.frameNavigations++;
          try {
            const result = frame.contentWindow!.navigation.navigate(story(i), {
              history: 'replace',
              info: { turbobook: 2 },
            });
            const rejected = (error?: Error) => {
              counts.frameRejected++;
              counts.frameFirstRejection ??= `${i}: ${error?.name} ${error?.message}`;
            };
            result.committed?.catch(rejected);
            result.finished?.catch(() => {});
          } catch (error) {
            counts.frameThrew++;
            counts.frameFirstError ??= `${i}: ${(error as Error).message}`;
          }
        }
      }, frameGap);
      const topTimer = top
        ? setInterval(() => {
            n++;
            try {
              history.replaceState(null, '', `?n=${n}`);
              counts.topWrites++;
            } catch (error) {
              counts.topThrew++;
              counts.topFirstError ??= `${n}: ${(error as Error).message}`;
            }
          }, topGap)
        : undefined;
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      clearInterval(frameTimer);
      clearInterval(topTimer);
      await new Promise((resolve) => setTimeout(resolve, 600));
      // One more of each right after, to see what state the budgets are in.
      let topAfter = 'ok';
      try {
        history.replaceState(null, '', '?after=1');
      } catch (error) {
        topAfter = (error as Error).message;
      }
      return {
        ...counts,
        sent: i,
        lastSent: `Hi, value ${i}!`,
        framesShow: elements.map(shows),
        statesShownPerFrame: shown.map((seen) => seen.size),
        frameUrls: elements.map((frame) =>
          decodeURIComponent(frame.contentWindow!.location.search),
        ),
        topUrl: location.search,
        topWriteRightAfter: topAfter,
      };
    },
    { frames, seconds, frameGap, topGap, prefix, top },
  );
  const allArrived = result.framesShow.every((text) => text === result.lastSent);
  out.runs.push({ label, frames, allArrived, ...result, pageErrors: errors.slice(0, 3) });
  await page.close();
}

await run(1, 'one frame, and the top page writes its URL');
await run(3, 'three frames at once, and the top page writes its URL');
await run(1, 'one frame, the top page writes nothing', { top: false });
console.log(JSON.stringify(out, null, 2));
await browser.close();
