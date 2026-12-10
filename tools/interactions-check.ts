// The Interactions panel: the steps of a run in the first HTML and as they happen, how a value and
// a failure read, the tab, and the step debugger against the story it holds.
// Usage: node tools/interactions-check.ts [base] [--static] [--browser chrome|webkit]      base: http://localhost:6700/__turbobook (dev) or http://localhost:6701 (static)
// Prints JSON. `failed` and `problems` should be empty.
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { chromium, webkit, type Locator } from 'playwright-core';

import {
  managerHref,
  parseManagerHref,
  parseStoryPageUrl,
  reports,
  type TestRun,
} from '../packages/turbobook/src/shared/contracts.ts';
import type { Heard } from './heard.ts';
import { placeOf, project, projectFile } from './project.ts';

const args = process.argv.slice(2);
const base = args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6700/__turbobook';
const live = !args.includes('--static');
const browserName = args.includes('--browser') ? args[args.indexOf('--browser') + 1] : 'chrome';
const basename = new URL(base).pathname.replace(/\/$/, '');
// In dev nothing runs until someone asks, and the first HTML of a page says what the last run that
// was asked for found. This check is about the panel, so it asks for a run first, as a person at the
// test widget would: of every story that is a test, or of these.
const runOf = async (storyIds?: string[]) => {
  if (!live) return;
  const post = await fetch(`${base}/api/tests/run.json`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ storyIds }),
  });
  for (
    let run = (await post.json()) as TestRun;
    run.running;
    run = await (await fetch(`${base}/api/tests.json`)).json()
  )
    await new Promise((resolve) => setTimeout(resolve, 100));
};
await runOf();

/** A layout shift, as Chrome reports it. Not in TypeScript's own types of the DOM. */
type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean };
/** What this script keeps on the manager's page: the stories whose run is over, the layout shifts, what the panel said, and what moved. */
declare const window: Window &
  typeof globalThis & {
    __ended: string[];
    __shifts: number[];
    __said: Set<string | undefined>;
    __moved: string[];
  };

const browser = await (browserName === 'webkit'
  ? webkit.launch()
  : chromium.launch({ channel: 'chrome' }));
const problems: string[] = [];
const passed: string[] = [];
const failed: object[] = [];

/** What the panel asked Vite to open in the editor. Nothing is opened: the request is answered here. */
const opened: string[] = [];
async function open() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  // A tall panel, so a whole list is on screen.
  await context.addInitScript(() =>
    localStorage.setItem('turbobook:layout', JSON.stringify({ '--panel-height': '700px' })),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  // Some stories fail on purpose, and a story page says so in its console.
  const meant =
    /Subscribe\.stories|expect\(|Failed to load resource|This story throws|The above error occurred|Expected the button to say/;
  page.on(
    'pageerror',
    (error) => meant.test(error.message) || problems.push(`pageerror: ${error.message}`),
  );
  page.on(
    'console',
    (message) =>
      message.type() === 'error' &&
      !meant.test(message.text()) &&
      problems.push(`console: ${message.text().slice(0, 300)}`),
  );
  // The stories whose run in this tab has said its last word, as the manager hears it.
  await page.addInitScript(() => {
    if (window.top !== window) return;
    window.__ended = [];
    addEventListener(
      'message',
      ({ data }: MessageEvent<Heard | null>) =>
        data?.turbobook === 2 &&
        data.kind === 'core/render' &&
        /played|failed/.test(data.value?.phase ?? '') &&
        window.__ended.push(data.storyId),
    );
  });
  await page.route(
    '**/__open-in-editor**',
    (route) => (
      opened.push(decodeURIComponent(new URL(route.request().url()).search)),
      route.fulfill({ status: 200, body: '' })
    ),
  );
  return page;
}
let page = await open();
// A step that cannot be done (a button that is not there) ends the run, and is one more problem.
process.on('uncaughtException', async (error) => {
  problems.push(
    `stopped after "${passed.at(-1)}": ${error.message.split('\n').slice(0, 3).join(' ')}`,
  );
  console.log(
    JSON.stringify(
      { base, browser: browserName, live, passed: passed.length, failed, problems },
      null,
      2,
    ),
  );
  await browser.close();
  process.exit(1);
});

async function expect(name: string, read: () => unknown, expected: unknown) {
  const deadline = Date.now() + 6000;
  let actual: unknown;
  do {
    actual = await Promise.resolve()
      .then(read)
      .catch((error: Error) => `threw: ${error.message.split('\n')[0]}`);
    if (JSON.stringify(actual) === JSON.stringify(expected)) return void passed.push(name);
    await new Promise((resolve) => setTimeout(resolve, 50));
  } while (Date.now() < deadline);
  failed.push({ name, expected, actual });
}

const SUBSCRIBES = 'fixture-subscribe--subscribes';
const at = (storyId: string, panel = 'interactions') =>
  new URL(managerHref(basename, { kind: 'story', storyId, panel, args: {}, globals: {} }), base)
    .href;
/** Opens a story, and waits until the page is alive and the story's run in the tab is over. */
const go = async (storyId: string, panel?: string) => {
  await page.goto(at(storyId, panel), { waitUntil: 'load' });
  await page.waitForFunction(
    (id) => window.__turbobookHydrated && window.__ended.includes(id),
    storyId,
  );
};
const story = () => page.frameLocator('iframe[data-story-frame]');
const panel = (target = page) => target.getByTestId('interactions');
const badge = (target = page) => target.getByTestId('test-status').innerText();
const control = (name: string) =>
  page
    .getByRole('toolbar', { name: 'Test playback controls' })
    .getByRole('button', { name, exact: true });
/** Every row: its step, how it went, and how it reads. */
const rows = (target = page) =>
  target
    .getByTestId('step')
    .evaluateAll((items) =>
      items.map((item): [number, string | undefined, string] => [
        Number(item.dataset.step),
        item.dataset.status,
        item.querySelector<HTMLElement>('[data-testid=call]')!.innerText,
      ]),
    );
const statuses = async (target = page) => (await rows(target)).map(([, status]) => status);
const boxes = (target = page) =>
  target
    .getByTestId('step')
    .evaluateAll((items) =>
      items.map((item) =>
        Object.values<number>(item.getBoundingClientRect().toJSON()).map(Math.round),
      ),
    );
/** The step the hold line is above. `0`: under the last row. `null`: there is no line. */
const heldBefore = () =>
  page.evaluate(() =>
    document.querySelector('[data-testid=held]')
      ? Number(document.querySelector('[data-testid=held]')!.closest('li')!.dataset.step ?? 0)
      : null,
  );
const tab = (target = page) =>
  target.getByRole('link', { name: /^Interactions/ }).getByTestId('tab-fact');
const tabSays = async (target = page) => [
  await tab(target).innerText(),
  await tab(target).getAttribute('data-status'),
];
/** What the frame was sent: the `pauseAfter` in its URL. And what the manager's own URL says of it, which is nothing. */
const sent = () =>
  page
    .locator('iframe[data-story-frame]')
    .evaluate((element: HTMLIFrameElement) => element.contentWindow!.location.href)
    .then((href) => parseStoryPageUrl(basename, href)?.globals.pauseAfter ?? null);
const inManagerUrl = () =>
  JSON.stringify(parseManagerHref(basename, page.url())).includes('pauseAfter');
/** The story itself: what is typed, and whether the form has answered. */
const form = async () => [
  await story().getByLabel('Email').inputValue(),
  await story().getByRole('status').count(),
];
const counts = (list: unknown[]) =>
  list.reduce<Record<string, number>>(
    (all, status) => ({ ...all, [String(status)]: (all[String(status)] ?? 0) + 1 }),
    {},
  );

// ───────────── The first paint is the last: the steps of the server's run, and the tab ─────────────

const CALLS = [
  [1, 'Fill in the form'],
  [2, 'canvas.getByLabelText("Email")'],
  [3, 'userEvent.type(<input>, "ada@example.com")'],
  [4, 'Send it'],
  [5, 'canvas.getByRole("button", { name: "Subscribe" })'],
  [6, 'userEvent.click(<button>)'],
  [7, 'The form says thanks'],
  [8, 'canvas.findByRole("status")'],
  [9, 'expect(<p>).toHaveTextContent("on its way to ada@example.com")'],
  [10, 'expect(onSubscribe).toHaveBeenCalledWith("ada@example.com")'],
  [11, 'canvas.queryByRole("alert")'],
  [12, 'expect(null).not.toBeInTheDocument()'],
  [13, 'afterEach()'],
  [14, 'canvas.queryAllByRole("alert")'],
  [15, 'canvas.queryAllByRole("status")'],
  [16, 'expect(1).toBeLessThanOrEqual(1)'],
];
{
  const loaded = await open();
  await loaded.addInitScript(() => {
    window.__shifts = [];
    try {
      new PerformanceObserver((list) =>
        window.__shifts.push(
          ...(list.getEntries() as LayoutShift[])
            .filter((entry) => !entry.hadRecentInput)
            .map((entry) => entry.value),
        ),
      ).observe({ type: 'layout-shift', buffered: true });
    } catch {
      // Only Chromium reports layout shifts. The boxes of the rows are compared in every browser.
    }
    // Everything the panel says while the page comes alive: its status, and how each step went.
    window.__said = new Set();
    const note = () => {
      const panel = document.querySelector<HTMLElement>('[data-testid=interactions]');
      if (panel?.dataset.status) window.__said.add(panel.dataset.status);
      for (const step of document.querySelectorAll<HTMLElement>('[data-testid=step]'))
        window.__said.add(step.dataset.status);
    };
    new MutationObserver(note).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-status'],
    });
  });
  // First what the server sent, with no script ever run, the story's included; then the same page alive.
  await loaded.goto(at(SUBSCRIBES), { waitUntil: 'networkidle' });
  const scripts = /\.m?js(\?|$)|\/@m\/|\/@id\/|\/@fs\/|\.tsx?(\?|$)/;
  await loaded.route(scripts, (route) => route.abort());
  await loaded.reload({ waitUntil: 'load' });
  const first = {
    rows: await rows(loaded),
    boxes: await boxes(loaded),
    badge: live ? await badge(loaded) : null,
    tab: await tabSays(loaded),
    open: await loaded
      .locator('.turbobook-tab[aria-current=page]')
      .evaluateAll((tabs) => tabs.map((tab) => tab.firstChild?.textContent)),
  };
  // A dev server renders the panel the URL names. A file server cannot read `?panel=`: the first
  // HTML of a static page has the first panel, and this one is there once the page has come to life.
  if (live) {
    await expect(
      'the first HTML has every step of the last run, each as it reads',
      () => first.rows.map(([id, , call]) => [id, call]),
      CALLS,
    );
    await expect(
      'all of them passed, and the panel says so',
      () => [counts(first.rows.map(([, status]) => status)), first.badge],
      [{ passed: 16 }, 'PASS'],
    );
  } else {
    await expect('the first HTML of a static page has the first panel', () => first.open, [
      'Controls',
    ]);
  }
  await expect(
    'the tab says how the test went in the first HTML, whichever panel is open',
    () => first.tab,
    ['16', 'success'],
  );
  await loaded.unroute(scripts);
  await loaded.reload({ waitUntil: 'load' });
  await loaded.waitForFunction(() => window.__turbobookHydrated);
  await expect(
    'alive, the tab’s own run says the same',
    async () => [
      (await rows(loaded)).map(([id, , call]) => [id, call]),
      counts(await statuses(loaded)),
      await badge(loaded),
      await tabSays(loaded),
    ],
    [CALLS, { passed: 16 }, 'PASS', ['16', 'success']],
  );
  if (live) await expect('and no row moved', () => boxes(loaded), first.boxes);
  // The run a page starts with confirms what the page came with: the panel never said that it runs, and no step was put back to waiting.
  await expect(
    'while that run went on, the panel said nothing it had not said in the first HTML, but which step was running',
    () =>
      loaded.evaluate(() =>
        [...window.__said]
          .filter((status) => status !== 'running')
          .sort((a, b) => String(a).localeCompare(String(b))),
      ),
    ['pass', 'passed'],
  );
  await expect('the browser saw no layout shift', () => loaded.evaluate(() => window.__shifts), []);
  await expect(
    'hydration found nothing to repair',
    () => loaded.evaluate(() => window.__turbobookRecoverable),
    [],
  );
  await loaded.context().close();
}

// ───────────── How it reads ─────────────

await go(SUBSCRIBES);
await expect(
  'a step in a group is indented under it, and a group in a group once more',
  () =>
    page
      .getByTestId('step')
      .evaluateAll((items) =>
        [1, 2, 4, 5, 7].map((id) =>
          Math.round(
            items[id - 1].querySelector('[data-testid=call]')!.getBoundingClientRect().x -
              items[0].querySelector('[data-testid=call]')!.getBoundingClientRect().x,
          ),
        ),
      ),
  [0, 20, 20, 40, 0],
);
await expect(
  'an element reads as an element',
  () => page.getByTestId('step').nth(2).getByTestId('element').innerText(),
  '<input>',
);
await go('fixture-subscribe--waits-and-spies');
await expect(
  '`waitFor` and `spyOn` are steps, and a class reads by its name',
  async () =>
    (await rows())
      .filter(([, , call]) => /waitFor|spyOn/.test(call))
      .map(([, status, call]) => [status, call]),
  [
    ['passed', 'spyOn(Storage, "setItem")'],
    ['passed', 'waitFor(() => {…})'],
  ],
);
await go('fixture-subscribe--mounts-itself');
await expect(
  'a play function that shows the story itself: `mount` is its first step',
  async () => (await rows()).map(([, status, call]) => [status, call]).slice(0, 3),
  [
    ['passed', 'mount()'],
    ['passed', 'canvas.getByLabelText("Email")'],
    ['passed', 'expect(<input>).toHaveValue("grace@example.com")'],
  ],
);

// ───────────── A story without a test, and the tab on another panel ─────────────

await go('example-button--primary');
await expect(
  'a story without a test says so, and its tab says nothing',
  async () => [await panel().innerText(), await tab().count()],
  [
    'This story has no test\n\nGive it a play function, and what it does is listed here, step by step.',
    0,
  ],
);
await go(SUBSCRIBES, 'controls');
await expect('the tab says how the test went with another panel open', tabSays, ['16', 'success']);

// ───────────── A failure: why, and where ─────────────

const FAILS = 'fixture-subscribe--fails-an-assertion';
// Where the assertion that fails is, read from the file, so a line added above it does not break this check.
const PLACE = (() => {
  const file = projectFile('src/stories/Subscribe.stories');
  const lines = readFileSync(path.join(project, file), 'utf8').split('\n');
  const line = lines.findIndex((text) => text.includes("toHaveTextContent('Thanks!')"));
  return `${placeOf(file, live).slice(1)}:${line + 1}:${lines[line].indexOf('toHaveTextContent') + 1}`;
})();
// The line of the throw in the story that fails by itself, read from the file in the same way.
const THROWS = (() => {
  const file = projectFile('src/stories/Counter.stories');
  const lines = readFileSync(path.join(project, file), 'utf8').split('\n');
  return `${placeOf(file, live).slice(1)}:${lines.findIndex((text) => text.includes('throw new Error(')) + 1}`;
})();
const failedStep = () => page.locator('[data-testid=step][data-status=failed]');
await go(FAILS);
await expect(
  'a failed run: the panel and the tab say so',
  async () => [await badge(), await tabSays()],
  ['FAIL', ['11', 'error']],
);
// The check after every story of this form runs after a play function that failed too.
await expect(
  'one step failed, the steps before it passed, and so did the check afterwards',
  statuses,
  [
    'passed',
    'passed',
    'passed',
    'passed',
    'passed',
    'passed',
    'failed',
    'passed',
    'passed',
    'passed',
    'passed',
  ],
);
await expect(
  'it says why, in the library’s words',
  () => page.getByTestId('step-error').innerText(),
  'expect(element).toHaveTextContent()\n\nExpected element to have text content:\n  Thanks!\nReceived:\n  Enter an email address.',
);
await expect(
  'and where in the author’s file',
  () => failedStep().getByTestId('place').innerText(),
  PLACE,
);
if (live) {
  await failedStep().getByTestId('place').click();
  await expect(
    'the place opens in the editor: Vite is asked, with the file from the project’s root',
    () => opened.at(-1),
    `?file=${PLACE.replace(/^@fs/, '')}`,
  );
  const stories = projectFile('src/stories/Subscribe.stories');
  await page
    .getByTestId('interactions')
    .getByRole('button', { name: path.basename(stories), exact: true })
    .click();
  await expect('and so does the story’s file', () => opened.at(-1), `?file=${stories}`);
} else {
  await expect(
    'a static build has no editor to open: the place is text',
    () =>
      page
        .getByTestId('interactions')
        .getByTestId('place')
        .evaluateAll((places) => places.map((place) => place.tagName)),
    ['SPAN', 'SPAN'],
  );
}
await go('fixture-subscribe--fails-with-diff');
await expect(
  'two values that differ come as a diff, coloured by side',
  () =>
    page.getByTestId('step-error').evaluate((pre) =>
      [...pre.children]
        .map((line): [Element, string] => [line, line.textContent.replace(/^\n/, '')])
        .filter(([, text]) => /^[-+] /.test(text))
        .map(([line, text]) => [
          text.slice(0, 10),
          /destructive/.test(line.className) ? 'received' : 'expected',
        ]),
    ),
  [
    ['- Expected', 'expected'],
    ['+ Received', 'received'],
    ['-   "email', 'expected'],
    ['-   "says"', 'expected'],
    ['+   "email', 'received'],
    ['+   "says"', 'received'],
  ],
);
const OUTSIDE = 'fixture-deep-deeper-deepest-counter--play-fails';
const html = async (storyId: string) => (await page.request.get(at(storyId))).text();
// A story tagged `!test` is not in a run of every test: this one is asked for by itself.
await runOf([OUTSIDE]);
// A dev server renders the panel the URL names; a static page has the first panel in its HTML.
if (live)
  await expect(
    'a play function that throws outside every step: the first HTML says that it failed',
    async () => /data-testid="interactions" data-status="fail"/.test(await html(OUTSIDE)),
    true,
  );
await go(OUTSIDE);
// The column of a `throw` differs between dev and a build, so the place is compared up to its line.
await expect(
  'and so does the page alive, with what it threw and where, under its one step',
  async () => [
    await badge(),
    await statuses(),
    await page.getByTestId('run-error').getByTestId('step-error').innerText(),
    (await page.getByTestId('run-error').getByTestId('place').innerText()).replace(/:\d+$/, ''),
  ],
  ['FAIL', ['passed'], 'Expected the button to say "Count: 2", but it says "Count: 1".', THROWS],
);
await go('fixture-deep-deeper-deepest-counter--throws');
await expect(
  'a story without a test that throws while it renders has no test to show: the canvas says what it threw',
  async () => (await panel().innerText()).split('\n')[0],
  'This story has no test',
);
await go('fixture-subscribe--fails-afterwards');
await expect(
  'a check after the play function that fails: the group and the step in it',
  async () => (await rows()).filter(([, status]) => status === 'failed').map(([, , call]) => call),
  ['afterEach()', 'expect(2).toBeLessThanOrEqual(1)'],
);

// ───────────── The step debugger: the story follows ─────────────

await go(SUBSCRIBES);
await expect(
  'the run in the tab is over',
  async () => [await story().getByRole('status').count(), await badge()],
  [1, 'PASS'],
);
await expect(
  'a finished run: nothing to go forward to',
  async () => [
    await badge(),
    await control('Go forward').isDisabled(),
    await control('Go to end').isDisabled(),
    await control('Go back').isDisabled(),
    await heldBefore(),
  ],
  ['PASS', true, true, false, null],
);
await expect(
  'a step the debugger can hold before is a button, and one that cannot wait is not',
  () =>
    page
      .getByTestId('step')
      .evaluateAll((items) =>
        items
          .map((item) => (item.querySelector('button') ? item.dataset.step : ''))
          .filter(Boolean),
      ),
  ['1', '3', '4', '6', '7', '8', '13'],
);

await control('Go to start').click();
await expect(
  'to the start: the story runs again and is held before its first step',
  async () => [await badge(), await heldBefore(), await sent(), await form()],
  ['PAUSED', 1, 0, ['', 0]],
);
await expect(
  'every step is still to come, and is listed from the last run',
  async () => counts(await statuses()),
  { waiting: 16 },
);
await expect(
  'there is nowhere to go back to',
  async () => [await control('Go back').isDisabled(), await control('Go to start').isDisabled()],
  [true, true],
);
await control('Go forward').click();
await expect(
  'forward: the group starts, the query in it cannot wait and runs on, and it holds before the typing',
  async () => [await heldBefore(), await sent(), (await statuses()).slice(0, 3), await form()],
  [3, 1, ['running', 'passed', 'waiting'], ['', 0]],
);
await control('Go forward').click();
await expect('forward: the address is typed', async () => [await heldBefore(), await form()], [
  4,
  ['ada@example.com', 0],
]);
await page.getByTestId('step').nth(7).getByRole('button').click();
await expect(
  'a step further down: the run goes on to there, and the form has answered',
  async () => [await heldBefore(), await sent(), await form(), counts(await statuses())],
  [8, 7, ['ada@example.com', 1], { passed: 6, running: 1, waiting: 9 }],
);
await control('Go back').click();
await expect(
  'back: the story runs again, up to the step before',
  async () => [await heldBefore(), await sent(), await form(), await badge()],
  [7, 6, ['ada@example.com', 1], 'PAUSED'],
);
await page.getByTestId('step').nth(2).getByRole('button').click();
await expect(
  'a step further up: the same, from the start',
  async () => [await heldBefore(), await form()],
  [3, ['', 0]],
);
await expect('the manager’s URL never says where the debugger stands', inManagerUrl, false);
await control('Go to end').click();
await expect(
  'to the end: the run is let go and finishes',
  async () => [
    await badge(),
    await heldBefore(),
    await sent(),
    counts(await statuses()),
    await form(),
  ],
  ['PASS', null, null, { passed: 16 }, ['ada@example.com', 1]],
);

// The last step it can be held before: one more step forward and nothing is left to hold for.
await control('Go back').click();
await expect(
  'back from a finished run: before the last step that can wait',
  async () => [await heldBefore(), await badge()],
  [13, 'PAUSED'],
);
await control('Go forward').click();
await expect(
  'forward from there finishes the run, and lets go',
  async () => [await badge(), await sent(), await heldBefore()],
  ['PASS', null, null],
);

// Faster than the story follows: every click counts from where the run was told to hold, so each is one more step.
await control('Go to start').click();
await expect('held at the start', heldBefore, 1);
for (let i = 0; i < 3; i++) await control('Go forward').click();
await expect(
  'three steps forward, one right after the other: held three stops further',
  async () => [await heldBefore(), await badge()],
  [6, 'PAUSED'],
);
await page.getByTestId('step').nth(12).getByRole('button').click();
await expect('held before the check afterwards', heldBefore, 13);
for (let i = 0; i < 2; i++) await control('Go back').click();
await expect(
  'two steps back, one right after the other: held two stops before',
  async () => [await heldBefore(), await sent()],
  [7, 6],
);
await expect(
  'the link to the story’s own page does not say where the debugger stands: that is not for sharing',
  () => page.locator('a[aria-label="Open the story page in a new tab"]').getAttribute('href'),
  `${basename}/preview/${SUBSCRIBES}/`,
);
await control('Rerun').click();
await expect(
  'run again: from the start to the end',
  async () => [await badge(), await heldBefore(), await sent(), counts(await statuses())],
  ['PASS', null, null, { passed: 16 }],
);

// A failed run is debugged like any other.
await go(FAILS);
await expect('the run in the tab has failed', badge, 'FAIL');
await control('Go back').click();
await expect(
  'back from a failed run: held before the last step that can wait, which is the check afterwards',
  async () => [await badge(), await heldBefore(), counts(await statuses())],
  ['PAUSED', 8, { passed: 6, failed: 1, waiting: 4 }],
);
await page.getByTestId('step').nth(4).getByRole('button').click();
await expect(
  'the click before the assertion that fails: held there, and nothing has failed yet',
  async () => [await heldBefore(), counts(await statuses())],
  [5, { running: 1, passed: 3, waiting: 7 }],
);
await control('Go to end').click();
await expect('to the end: it fails again', async () => [await badge(), counts(await statuses())], [
  'FAIL',
  { passed: 10, failed: 1 },
]);

// ───────────── A hold belongs to the story that is open ─────────────

await go(SUBSCRIBES);
await expect(
  'the run in the tab is over',
  async () => [await story().getByRole('status').count(), await badge()],
  [1, 'PASS'],
);
await control('Go to start').click();
await expect('held', heldBefore, 1);
await page.getByRole('link', { name: 'Controls', exact: true }).click();
await expect('another panel: the story stays held', async () => [await sent(), await form()], [
  0,
  ['', 0],
]);
await page.getByRole('treeitem', { name: 'Default' }).click();
await page.waitForURL(/fixture-subscribe--default/);
await page.getByRole('treeitem', { name: 'Subscribes' }).click();
await page.waitForURL(/fixture-subscribe--subscribes/);
await expect(
  'another story and back: the hold is gone, and the story plays',
  async () => [await sent(), await form()],
  [null, ['ada@example.com', 1]],
);

// ───────────── A press in the manager while the play function types ─────────────

// A play function types into whatever has the focus in its page, and a browser has one focus. A
// press in the manager used to take it: the rest of the keys went nowhere, and the test failed for
// no reason of its own. A press on a button or a link takes no focus from a story that is running.
const pressed: [where: string, find: () => Locator][] = [
  ['a tab of the panel', () => page.getByRole('link', { name: 'Actions', exact: true })],
  [
    'a button of the panel’s bar',
    () => page.getByRole('button', { name: 'Move addon panel to the right' }),
  ],
];
for (const [where, find] of pressed) {
  await go('fixture-subscribe--default', 'controls');
  const box = (await find().boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const typing = page.evaluate(
    (steps) =>
      new Promise<void>((resolve) => {
        addEventListener('message', function hear({ data }: MessageEvent<Heard | null>) {
          if (
            data?.turbobook !== 2 ||
            data.kind !== steps ||
            data.value?.name !== 'userEvent.type' ||
            data.value.status !== 'running'
          )
            return;
          removeEventListener('message', hear);
          resolve();
        });
      }),
    reports.steps.kind,
  );
  await page.getByRole('treeitem', { name: 'Subscribes', exact: true }).click();
  await typing;
  await page.mouse.click(x, y);
  await page.waitForFunction((id) => window.__ended.includes(id), SUBSCRIBES);
  await expect(
    `a press on ${where} while the play function types: every key arrived, and the form was sent`,
    form,
    ['ada@example.com', 1],
  );
}

// ───────────── A server that knows nothing of a story's run ─────────────

// What dev has before a run was remembered, and any machine without Chrome: no steps, no summary,
// not even whether the story has a test. The story page of the tab says all of it as it plays.
// What arrives may only be added: nothing that is on the page moves for it.
await page.context().close();
page = await open();
await page.route('**/api/interactions/*.json', (route) =>
  route.fulfill({ json: { test: null, error: null } }),
);
await page.route(`**/api/story/${SUBSCRIBES}.json`, async (route) => {
  const { prepared, status, render, ...story } = await (await route.fetch()).json();
  await route.fulfill({ json: { ...story, facts: {} } });
});
await go('example-button--primary');
await page.evaluate(() => {
  window.__moved = [];
  window.__said = new Set();
  const first = new Map();
  const look = () => {
    const status = document.querySelector<HTMLElement>('[data-testid=interactions]')?.dataset
      .status;
    if (status) window.__said.add(status);
    // Every step, the debugger's bar and every tab: where each was when it was first seen, and whether it is still there.
    for (const part of document.querySelectorAll<HTMLElement>(
      '[data-testid=step], [role=toolbar][aria-label="Test playback controls"], a.turbobook-tab',
    )) {
      const key = part.dataset.step ?? part.getAttribute('aria-label') ?? part.getAttribute('href');
      const { x, y, height } = part.getBoundingClientRect();
      const box = [x, y, height].map(Math.round).join();
      const before = first.getOrInsert(key, box);
      if (before !== box) window.__moved.push(`${key}: ${before} -> ${box}`);
    }
    requestAnimationFrame(look);
  };
  look();
});
await page.getByRole('treeitem', { name: 'Subscribe', exact: true }).click();
await page.getByRole('treeitem', { name: 'Subscribes', exact: true }).click();
await page.waitForFunction((id) => window.__ended.includes(id), SUBSCRIBES);
await expect(
  'nothing known of a story: its steps arrive as it plays, and the panel and the tab end as they do with a server that knew',
  async () => [
    (await rows()).map(([id, , call]) => [id, call]),
    counts(await statuses()),
    await badge(),
    await tabSays(),
  ],
  [CALLS, { passed: 16 }, 'PASS', ['16', 'success']],
);
await expect(
  'that run was shown as a run, since there was nothing else to show',
  () => page.evaluate(() => [...window.__said].sort((a, b) => String(a).localeCompare(String(b)))),
  ['pass', 'runs'],
);
await expect(
  'and nothing that was on the page moved for it: no step, not the debugger’s bar, no tab',
  () => page.evaluate(() => window.__moved),
  [],
);

console.log(
  JSON.stringify(
    { base, browser: browserName, live, passed: passed.length, failed, problems },
    null,
    2,
  ),
);
await browser.close();
process.exit(failed.length + problems.length > 0 ? 1 : 0);
