// The test widget: that it is in the first HTML, and that a person can ask for a run of every
// story, of a component and of one story, see it get further, stop it, and switch watch mode; that
// what the run found shows in the widget and in the tree; and that a static build shows the run of
// its build and offers nothing it cannot do.
// The dev run edits a file of the host app, for watch mode, and puts it back.
// Usage: node tools/tests-check.ts [base] [--static] [--shots <folder>]      base: http://localhost:6700/__turbobook (dev) or http://localhost:6701 (static)
// Prints JSON. `failed` and `problems` should be empty. With `--shots` it also writes pictures of the widget, light and dark.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { chromium, type Page } from 'playwright-core';

import {
  isTest,
  type Found,
  type Statuses,
  type TestRun,
} from '../packages/turbobook/src/shared/contracts.ts';
import { countStatuses, storiesBelow, type Row } from '../packages/turbobook/src/shared/tree.ts';
import { FAILING_TEST_SAYS, writeAFailingTest } from './failing-test.ts';
import { project, projectFile } from './project.ts';

const args = process.argv.slice(2);
const base = args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6700/__turbobook';
const live = !args.includes('--static');
const shots = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : undefined;
if (shots) mkdirSync(shots, { recursive: true });

/** A layout shift, as Chrome reports it. Not in TypeScript's own types of the DOM. */
type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean };
/** What this script keeps on the manager's page: the layout shifts. */
declare const window: Window & typeof globalThis & { __shifts: number[] };

const browser = await chromium.launch({ channel: 'chrome' });
const problems: string[] = [];
const passed: string[] = [];
const failed: object[] = [];

async function open(colorScheme: 'light' | 'dark' = 'light') {
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, colorScheme });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  // Some stories fail on purpose, and a story page says so in its console.
  const meant =
    /\.stories|expect\(|Failed to load resource|This story throws|The above error occurred|Expected the button to say|Unable to find/;
  page.on(
    'pageerror',
    (error) =>
      meant.test(error.message) ||
      error.message.includes(FAILING_TEST_SAYS) ||
      problems.push(`pageerror: ${error.message}`),
  );
  page.on(
    'console',
    (message) =>
      message.type() === 'error' &&
      !meant.test(message.text()) &&
      !message.text().includes(FAILING_TEST_SAYS) &&
      problems.push(`console: ${message.text().slice(0, 300)}`),
  );
  await page.addInitScript(() => {
    if (window.top !== window) return;
    window.__shifts = [];
    new PerformanceObserver((list) =>
      window.__shifts.push(
        ...(list.getEntries() as LayoutShift[])
          .filter((entry) => !entry.hadRecentInput)
          .map((entry) => entry.value),
      ),
    ).observe({ type: 'layout-shift', buffered: true });
  });
  return page;
}
const page = await open();
process.on('uncaughtException', async (error) => {
  problems.push(
    `stopped after "${passed.at(-1)}": ${error.message.split('\n').slice(0, 3).join(' ')}`,
  );
  console.log(JSON.stringify({ base, live, passed: passed.length, failed, problems }, null, 2));
  await browser.close();
  process.exit(1);
});

async function expect(name: string, read: () => unknown, expected: unknown, ms = 6000) {
  const deadline = Date.now() + ms;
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

const json = async <Answer>(address: string): Promise<Answer> =>
  (await fetch(`${base}/api/${address}.json`)).json();
/** A write, as the widget sends it. */
const post = (address: string, body: object = {}) =>
  fetch(`${base}/api/${address}.json`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const run = () => json<TestRun>('tests');
const over = async (ms = 90_000) => {
  for (
    const deadline = Date.now() + ms;
    Date.now() < deadline;
    await new Promise((resolve) => setTimeout(resolve, 100))
  )
    if (!(await run()).running) return true;
  return false;
};

// What a run found: a story that is a test and fails is one of it, and the project has none (`failing-test.ts`).
if (live) await writeAFailingTest(base);
const rows = await json<Row[]>('sidebar');
const stories = rows.filter((row) => row[2] === 's');
/** How many stories are tests, as in Storybook: a story tagged `!test` is not one. Asked once the stories have run, so asking runs nothing. */
const testCount = async () => {
  // Those of a docs file too, which the sidebar does not list.
  const components = await json<{ stories: { id: string }[] }[]>('components');
  const ids = components.flatMap(({ stories }) => stories.map(({ id }) => id));
  const every = await Promise.all(ids.map((id) => json<{ tags: string[] }>(`story/${id}`)));
  return every.filter(isTest).length;
};
const BUTTON = 'example-button--primary';
const widget = page.getByTestId('tests');
const said = () => widget.getByTestId('tests-said').innerText();
const hydrated = (target: Page = page) =>
  target.waitForFunction(() => window.__turbobookHydrated === true);
/** The widget and the end of the tree above it, as a picture. */
const shoot = async (name: string, target: Page = page) => {
  if (!shots) return;
  // Not with the pointer on a button: the picture is of what the widget says, not of a hover.
  await target.mouse.move(0, 0);
  await target.waitForTimeout(250);
  const box = (await target.getByTestId('sidebar').boundingBox())!;
  await target.screenshot({
    path: path.join(shots, `${name}.png`),
    clip: { x: box.x, y: box.y + box.height - 330, width: box.width, height: 330 },
  });
};
const html = async (pathname: string) => (await fetch(base + pathname)).text();

if (live) {
  // Whatever a run before this one left: nothing runs, and nobody watches.
  await post('tests/stop');
  await post('tests/watch', { watching: false });
}

// 1. The first HTML has the widget, with what the server knows of the run.
{
  const first = await html(`/story/${BUTTON}`);
  const state = await run();
  await expect('the widget is in the first HTML', () => /data-testid="tests"/.test(first), true);
  await expect(
    'with a button to run the tests where a server stays, and none in a static build',
    () => [/Run tests<\/button>/.test(first), /Tests of this build/.test(first)],
    [live, !live],
  );
  if (!live) {
    await expect(
      'a static build says how the run of its build went',
      () => [
        state.running,
        state.total === state.done,
        state.total > 0,
        typeof state.ms,
        new RegExp(`Ran ${state.total} tests in `).test(first),
      ],
      [false, true, true, 'number', true],
    );
    await expect('and its run was of every story that is a test', testCount, state.total);
  }
}

await page.goto(`${base}/story/${BUTTON}`, { waitUntil: 'load' });
await hydrated();
await expect(
  'the page came to life without repairing what the server made',
  () => page.evaluate(() => window.__turbobookRecoverable),
  [],
);
await shoot(live ? 'idle' : 'static');

// 2. The bar opens what is tested.
{
  const toggle = widget.getByRole('button', { name: 'Expand testing module' });
  await expect(
    'closed, what the bar opens cannot be reached',
    () => widget.getByTestId('tests-said').isVisible(),
    false,
  );
  await widget.hover();
  await toggle.click();
  await expect(
    'the bar opens it, and says so',
    async () => [
      await widget
        .getByRole('button', { name: 'Collapse testing module' })
        .getAttribute('aria-expanded'),
      await widget.getByTestId('tests-said').isVisible(),
    ],
    ['true', true],
  );
  await expect(
    'a line per panel that shows a fact of a run',
    () =>
      widget
        .getByRole('listitem')
        .allInnerTexts()
        .then((lines) => lines.map((line) => line.split('\n')[0])),
    ['Interactions', 'Accessibility'],
  );
  await page.waitForTimeout(300);
  await shoot(live ? 'idle-open' : 'static-open');
}

if (live) {
  // 3. A run of every story: it gets further, and the widget follows it.
  {
    await widget.getByRole('button', { name: 'Start test run' }).click();
    await expect(
      'a press on the button asks the server for a run of every story that is a test',
      async () => [
        (await run()).running,
        (await run()).total > 0 && (await run()).total < stories.length,
      ],
      [true, true],
    );
    await expect(
      'the widget says that it runs, and offers to stop it',
      async () => [
        /^(Starting\.\.\.|Testing\.\.\. \d+\/\d+)$/.test(await said()),
        await widget.getByRole('button', { name: 'Stop test run' }).isVisible(),
        await widget.getByRole('button', { name: 'Running...' }).isDisabled(),
      ],
      [true, true, true],
    );
    await expect(
      'and how far it is',
      async () => /^Testing\.\.\. [1-9]\d*\/\d+$/.test(await said()),
      true,
      30_000,
    );
    await shoot('running');
    const dark = await open('dark');
    await dark.goto(`${base}/story/${BUTTON}`, { waitUntil: 'load' });
    await hydrated(dark);
    await dark.getByTestId('tests').click();
    await dark.waitForTimeout(350);
    await shoot('running-dark', dark);
    await dark.context().close();

    await expect('the run comes to an end', over, true, 95_000);
    const state = await run();
    await expect(
      'and the widget says how many it ran and how long it took',
      said,
      `Ran ${state.total} tests in ${state.ms! < 1000 ? `${state.ms} ms` : state.ms! < 60_000 ? `${(state.ms! / 1000).toFixed(1)} s` : `${Math.floor(state.ms! / 60_000)} min ${Math.round((state.ms! % 60_000) / 1000)} s`}`,
    );
    await expect(
      'the run is of every story that is a test, and all of them had theirs',
      async () => [state.done, state.error, await testCount()],
      [state.total, undefined, state.total],
    );
  }

  // 4. What the run found: two counts, a dot per kind of check, and the marks in the tree.
  {
    const statuses = await json<Statuses>('statuses');
    const found = await json<Found>('found');
    const counts = countStatuses(rows, statuses);
    await expect(
      'the run found a test that fails, and stories with a warning; nothing of the stories that are no test',
      () => [counts.error, counts.warning! > 0],
      [1, true],
    );
    await expect(
      'the widget counts the stories with an error and those with a warning',
      async () => [
        await widget.getByTestId('tests-errors').innerText(),
        await widget.getByTestId('tests-warnings').innerText(),
      ],
      [String(counts.error), String(counts.warning)],
    );
    // A count shows when some stories need someone; a kind of check that passed everywhere shows its dot alone.
    await expect(
      'a kind of check says in how many stories it found an error or a warning',
      async () => [
        await widget.getByTestId('tests-found-interactions').innerText(),
        await widget.getByTestId('tests-found-accessibility').innerText(),
      ],
      [String(found['core/test'].count || ''), String(found['a11y/result'].count || '')],
    );
    await expect(
      'a story that failed is marked in the tree',
      () =>
        page
          .locator('.turbobook-row:has(> .turbobook-mark[data-status=error])')
          .count()
          .then((count) => count > 0),
      true,
    );
    await page.waitForTimeout(400);
    await shoot('failures');

    await widget.getByTestId('tests-errors').click();
    await expect(
      'a press on a count narrows the sidebar to those stories, in the URL',
      async () => [
        new URL(page.url()).searchParams.get('status'),
        await widget.getByTestId('tests-errors').getAttribute('aria-pressed'),
      ],
      ['error', 'true'],
    );
    await expect(
      'and every component the tree then shows has a story with an error below it',
      async () => {
        const shown = await page
          .locator('.turbobook-row[data-type=c]')
          .evaluateAll((list) =>
            list.map((row) => row.querySelector('.turbobook-mark')?.getAttribute('data-status')),
          );
        return [shown.length > 0, shown.every((status) => status === 'error')];
      },
      [true, true],
    );
    await shoot('failures-narrowed');
    await widget.getByTestId('tests-errors').click();
    await expect(
      'a second press shows every story again',
      () => new URL(page.url()).searchParams.get('status'),
      null,
    );

    await widget.getByTestId('tests-found-accessibility').click();
    await expect(
      'a press on a dot opens the first story with that worst status, on the panel that shows it',
      () => {
        const { pathname, searchParams } = new URL(page.url());
        return [pathname, searchParams.get('panel')];
      },
      [`${new URL(base).pathname}/story/${found['a11y/result'].storyId}`, 'accessibility'],
    );
    await expect(
      'whose tab says the same',
      () =>
        page
          .getByRole('link', { name: /^Accessibility/ })
          .getByTestId('tab-fact')
          .getAttribute('data-status'),
      found['a11y/result'].status,
    );
    await expect(
      'no layout shift while all of this arrived',
      () => page.evaluate(() => window.__shifts.filter((shift) => shift > 0.001)),
      [],
    );
  }

  // 5. A run of one story, and of a component, from the menu of a row.
  {
    await page.goto(`${base}/story/${BUTTON}`, { waitUntil: 'load' });
    await hydrated();
    const row = page.getByRole('treeitem', { name: 'Primary', exact: true });
    await row.hover();
    await row.locator('.turbobook-mark').click();
    await page.getByTestId('story-menu').getByRole('menuitem', { name: 'Run tests' }).click();
    await expect(
      'the menu of a story asks for a run of that story',
      async () => [await over(), (await run()).total, (await run()).done],
      [true, 1, 1],
    );
    await expect(
      'which the widget says, also while it is closed for this page',
      async () =>
        (await widget.getByTestId('tests-said').textContent())!.startsWith('Ran 1 test in '),
      true,
    );

    // The component of the story that is open: another one can have the same name.
    const component = page.getByRole('treeitem', { name: 'Button', exact: true, expanded: true });
    await component.hover();
    await component.locator('.turbobook-mark').click();
    const below = storiesBelow(rows, 'example-button');
    await expect(
      'the menu of a component offers a run of the stories below it',
      () => page.getByTestId('branch-menu').getByRole('menuitem').innerText(),
      `Run ${below.length} tests`,
    );
    await page.getByTestId('branch-menu').getByRole('menuitem').click();
    await expect(
      'and asks for it',
      async () => [await over(), (await run()).total, (await run()).done],
      [true, below.length, below.length],
    );
    await expect(
      'the component stayed open: the press was on its mark',
      () => component.getAttribute('aria-expanded'),
      'true',
    );
  }

  // 6. A run that is stopped is of what it ran.
  {
    await widget.click();
    await widget.getByRole('button', { name: 'Start test run' }).click();
    await expect(
      'a run of every story is under way',
      async () => (await run()).done > 0,
      true,
      30_000,
    );
    await widget.getByRole('button', { name: 'Stop test run' }).click();
    await expect('a press on stop ends it', over, true, 30_000);
    const state = await run();
    await expect(
      'and it is of the stories that had their run by then, fewer than all',
      () => [state.total === state.done, state.total < stories.length],
      [true, true],
    );
    await expect(
      'which the widget says',
      async () => (await said()).startsWith(`Ran ${state.total} test`),
      true,
    );
  }

  // 7. Watch mode: a change asks for a run of the stories it reached.
  {
    const file = path.join(project, projectFile('src/stories/Header'));
    const original = readFileSync(file, 'utf8');
    try {
      const eye = widget.getByRole('button', { name: 'Watch mode' });
      await expect(
        'the eye says watch mode is off',
        () => eye.getAttribute('aria-pressed'),
        'false',
      );
      await eye.click();
      await expect(
        'the eye switches watch mode on, on the server',
        async () => [(await run()).watching, await eye.getAttribute('aria-pressed')],
        [true, 'true'],
      );
      await shoot('watching');
      writeFileSync(
        file,
        `${original}\n${file.endsWith('.vue') ? '<!-- tests-check -->' : '// tests-check'}\n`,
      );
      const reached =
        storiesBelow(rows, 'example-header').length + storiesBelow(rows, 'example-page').length;
      // The stories of Header and Page load it, and so can a docs page's own stories, which the sidebar does not list.
      await expect(
        'a save runs the stories that load the file, and not every story',
        async () => {
          const state = await run();
          return [
            !state.running && state.done === state.total,
            state.total >= reached,
            state.total < stories.length,
          ];
        },
        [true, true, true],
        30_000,
      );
      await eye.click();
      await expect('the eye switches it off again', async () => (await run()).watching, false);
      const before = await run();
      writeFileSync(file, original);
      await page.waitForTimeout(2500);
      await expect('and then a save runs nothing', run, before);
    } finally {
      writeFileSync(file, original);
      await post('tests/watch', { watching: false });
    }
  }

  // 8. The widget, light and dark, once a run of every story is over.
  if (shots) {
    await post('tests/run');
    await over();
    for (const scheme of ['light', 'dark'] as const) {
      const shown = await open(scheme);
      await shown.goto(`${base}/story/${BUTTON}`, { waitUntil: 'load' });
      await hydrated(shown);
      await shoot(`ran-closed-${scheme}`, shown);
      await shown.getByTestId('tests').click();
      await shown.waitForTimeout(350);
      await shoot(`ran-${scheme}`, shown);
      await shown.context().close();
    }
  }
} else {
  // A static build: the counts and the dots are those of its build, and nothing asks for a run.
  // It has no test that fails (it would not have built), so no count of errors.
  const statuses = await json<Statuses>('statuses');
  const counts = countStatuses(rows, statuses);
  await expect(
    'the widget counts what the run of the build found',
    async () => [
      counts.error ?? null,
      await widget.getByTestId('tests-errors').count(),
      await widget.getByTestId('tests-warnings').innerText(),
    ],
    [null, 0, String(counts.warning)],
  );
  await expect(
    'and offers neither a run nor watch mode',
    async () => [await widget.getByRole('button', { name: /run|Watch/i }).count(), await said()],
    [0, `Ran ${(await run()).total} tests in ${((await run()).ms! / 1000).toFixed(1)} s`],
  );
  await widget.getByTestId('tests-warnings').click();
  await expect(
    'a count narrows the sidebar here too',
    () => new URL(page.url()).searchParams.get('status'),
    'warning',
  );
  await widget.getByTestId('tests-warnings').click();
  const component = page.getByRole('treeitem', { name: 'Button', exact: true, expanded: true });
  await expect(
    'a component has no menu: there is nothing to ask',
    () => component.locator('.turbobook-mark[data-menu]').count(),
    0,
  );
  await page.getByRole('treeitem', { name: 'Primary', exact: true }).hover();
  await page
    .getByRole('treeitem', { name: 'Primary', exact: true })
    .locator('.turbobook-mark')
    .click();
  await expect(
    'and the menu of a story does not offer a run',
    async () => [
      await page.getByTestId('story-menu').isVisible(),
      await page.getByTestId('story-menu').getByRole('menuitem', { name: 'Run tests' }).count(),
    ],
    [true, 0],
  );
  if (shots) {
    const dark = await open('dark');
    await dark.goto(`${base}/story/${BUTTON}`, { waitUntil: 'load' });
    await hydrated(dark);
    await dark.getByTestId('tests').click();
    await dark.waitForTimeout(350);
    await shoot('static-open-dark', dark);
  }
}

console.log(JSON.stringify({ base, live, passed: passed.length, failed, problems }, null, 2));
await browser.close();
process.exit(failed.length + problems.length > 0 ? 1 : 0);
