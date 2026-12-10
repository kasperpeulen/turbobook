// Checks on the shell. Usage: node tools/shell-checks.ts <base> [--static]
//  1. The layout a browser remembers is there before the manager's JavaScript runs, and nothing moves when it does.
//  2. Shortcuts hide and show the sidebar, the panel and the toolbar, and move the panel. A key
//     pressed in the story frame reaches them, and the same message from another window does not.
//  3. A drag changes a size, and a reload keeps it.
//  4. A narrow screen has the bar, and the sidebar and the panel as drawers.
//  5. A story that does not exist shows its error next to a sidebar that still works (dev only).
import { chromium, type Page } from 'playwright-core';

import type { Up } from '../packages/turbobook/src/shared/contracts.ts';

/** A layout shift, as Chrome reports it. Not in TypeScript's own types of the DOM. */
type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean };
/** What this script keeps on the manager's page: the size of every layout shift. */
declare const window: Window & typeof globalThis & { __shifts: number[] };

const base = process.argv[2];
const isStatic = process.argv.includes('--static');
const story = `${base}/story/example-button--primary`;
const browser = await chromium.launch({ channel: 'chrome' });
const out = { problems: [] as string[] };
const expect = (name: string, actual: unknown, expected: unknown) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    out.problems.push(`${name}: ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
};

async function open({
  width = 1440,
  height = 900,
  remembered,
  scripts = true,
}: {
  width?: number;
  height?: number;
  remembered?: Record<string, string>;
  scripts?: boolean;
} = {}) {
  const context = await browser.newContext({ viewport: { width, height } });
  if (remembered)
    await context.addInitScript(
      (value) => localStorage.setItem('turbobook:layout', value),
      JSON.stringify(remembered),
    );
  const page = await context.newPage();
  page.on('pageerror', (error) => out.problems.push(error.message));
  // Without its modules the manager is the server's HTML, the stylesheet and the script in the head: the first paint.
  if (!scripts) await page.route(/\.m?js(\?|$)|\/@m\/|\/@id\//, (route) => route.abort());
  await page.addInitScript(() => {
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

/** The parts of the shell that are out of reach: of the pointer, of the keyboard and of a screen reader. */
const inert = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.turbobook-shell [inert]')]
      .map((part) => part.className.replace('turbobook-', '').split(' ')[0])
      .sort(),
  );

/** Where the parts of the shell are. A part that is not shown has no box. */
const boxes = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      ['sidebar', 'toolbar', 'canvas', 'panel'].map((name) => {
        const element = document.querySelector(`[data-testid="${name}"]`);
        const { x, y, width, height } =
          element?.getBoundingClientRect() ?? ({} as Partial<DOMRect>);
        return [
          name,
          element?.checkVisibility({ visibilityProperty: true })
            ? [x, y, width, height].map((side) => Math.round(side!)).join(' ')
            : null,
        ];
      }),
    ),
  );

// 1. Before the JavaScript, and after it.
const layouts: [string, Record<string, string> | undefined, Record<string, string | null>][] = [
  [
    'default',
    undefined,
    {
      sidebar: '0 0 299 900',
      toolbar: '300 0 1140 40',
      canvas: '300 40 1140 560',
      panel: '300 600 1140 300',
    },
  ],
  [
    'sizes',
    { '--nav-width': '420px', '--panel-height': '200px' },
    {
      sidebar: '0 0 419 900',
      toolbar: '420 0 1020 40',
      canvas: '420 40 1020 660',
      panel: '420 700 1020 200',
    },
  ],
  [
    'panel at the right',
    { 'panel-position': 'right', '--panel-width': '500px' },
    {
      sidebar: '0 0 299 900',
      toolbar: '300 0 640 40',
      canvas: '300 40 640 860',
      panel: '940 0 500 900',
    },
  ],
  [
    'all hidden',
    { nav: 'hidden', panel: 'hidden', toolbar: 'hidden' },
    { sidebar: null, toolbar: null, canvas: '0 0 1440 900', panel: null },
  ],
];
// Tabs that do not fit, in a narrow panel at the right: the button that scrolls them on is there before the JavaScript.
{
  const scrollButtons = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll('.turbobook-tabs-scroll')].map(
        (button) => getComputedStyle(button).display,
      ),
    );
  const bare = await open({
    remembered: { 'panel-position': 'right', '--panel-width': '300px' },
    scripts: false,
  });
  await bare.goto(story, { waitUntil: 'domcontentloaded' });
  // A scroll state is known after a layout of the page.
  await bare
    .waitForFunction(
      () =>
        getComputedStyle(document.querySelectorAll('.turbobook-tabs-scroll')[1]).display === 'flex',
      null,
      { timeout: 3000 },
    )
    .catch(() => {});
  expect('tabs that do not fit, before the JavaScript', await scrollButtons(bare), [
    'none',
    'flex',
  ]);
  await bare.context().close();
}
for (const [name, remembered, expected] of layouts) {
  const bare = await open({ remembered, scripts: false });
  await bare.goto(story, { waitUntil: 'domcontentloaded' });
  expect(`${name}, before the JavaScript`, await boxes(bare), expected);
  await bare.context().close();

  const page = await open({ remembered });
  await page.goto(story);
  await page.frameLocator('iframe[data-story-frame]').getByRole('button').first().waitFor();
  await page.waitForTimeout(300);
  expect(`${name}, after it`, await boxes(page), expected);
  expect(`${name}, layout shifts`, await page.evaluate(() => window.__shifts), []);
  expect(`${name}, hydration errors`, await page.evaluate(() => window.__turbobookRecoverable), []);
  await page.context().close();
}

{
  const page = await open();
  await page.goto(story);
  await page.getByTestId('panel').waitFor();
  const remembered = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('turbobook:layout') ?? '{}'));

  // 2. Shortcuts.
  await page.keyboard.press('Alt+KeyS');
  await page.keyboard.press('Alt+KeyA');
  await page.keyboard.press('Alt+KeyT');
  expect('shortcuts, all hidden', await boxes(page), {
    sidebar: null,
    toolbar: null,
    canvas: '0 0 1440 900',
    panel: null,
  });
  await page.keyboard.press('Alt+KeyT');
  await page.getByRole('button', { name: 'Exit full screen' }).click();
  await page.keyboard.press('Alt+KeyD');
  expect('shortcuts, panel at the right', (await boxes(page)).panel, '1040 0 400 900');
  expect('shortcuts, remembered', await remembered(), { 'panel-position': 'right' });
  await page.getByRole('button', { name: 'Move addon panel to the bottom' }).click();
  await page.keyboard.press('Alt+KeyF');
  expect('full screen', await boxes(page), {
    sidebar: null,
    toolbar: '0 0 1440 40',
    canvas: '0 40 1440 860',
    panel: null,
  });
  await page.keyboard.press('Alt+KeyF');

  // A key pressed in the story goes up to the shortcuts, from the frame the manager holds. The same
  // message from a window the manager does not hold (here the manager's own) is nobody's.
  const shown = { sidebar: '0 0 299 900', panel: '300 600 1140 300' };
  const parts = async () => {
    const { sidebar, panel } = await boxes(page);
    return { sidebar, panel };
  };
  await page.frameLocator('iframe[data-story-frame]').locator('body').press('Alt+KeyF');
  await page.waitForTimeout(100);
  expect('a key in the story frame reaches the shortcuts', await parts(), {
    sidebar: null,
    panel: null,
  });
  await page.frameLocator('iframe[data-story-frame]').locator('body').press('Alt+KeyF');
  await page.waitForTimeout(100);
  expect('and back', await parts(), shown);
  await page.evaluate(() => {
    const key = { key: 'ƒ', code: 'KeyF', alt: true, ctrl: false, meta: false, shift: false };
    window.postMessage(
      { turbobook: 2, doc: 'stranger', run: 1, storyId: 'x', type: 'key', key } satisfies Up,
      '*',
    );
  });
  await page.waitForTimeout(100);
  expect('a key from a window the manager holds no frame of does nothing', await parts(), shown);

  // The keys 1, 2 and 3 move the focus to the sidebar, the canvas and the panel, and show a part that is hidden.
  const focused = () =>
    page.evaluate(() => {
      const element = document.activeElement!;
      return element
        .closest('.turbobook-nav, .turbobook-canvas, .turbobook-panel')!
        .className.split(' ')[0];
    });
  // A press on the toolbar, not on the canvas: a key pressed in the story's frame is the story's.
  await page.getByRole('toolbar').click({ position: { x: 600, y: 20 } });
  await page.keyboard.press('Alt+KeyS');
  await page.keyboard.press('Digit1');
  expect('key 1: the sidebar is shown again', (await boxes(page)).sidebar !== null, true);
  expect('key 1: the focus is in the sidebar', await focused(), 'turbobook-nav');
  await page.keyboard.press('Digit3');
  expect('key 3: the focus is in the panel', await focused(), 'turbobook-panel');
  await page.keyboard.press('Digit2');
  expect('key 2: the focus is on the canvas', await focused(), 'turbobook-canvas');
  // The first stop of the Tab key goes past the sidebar.
  await page.reload();
  await page.getByTestId('panel').waitFor();
  await page.keyboard.press('Tab');
  expect(
    'the skip link comes first',
    await page.evaluate(() => document.activeElement!.textContent),
    'Skip to content',
  );
  await page.keyboard.press('Enter');
  expect(
    'and leads to the page',
    await page.evaluate(() => document.activeElement!.id),
    'turbobook-main',
  );

  // 3. Drags.
  // A drag moves the edge by as much as the pointer moves. Taken by the edge itself, the edge ends where the pointer does.
  const drag = async (label: string, to: [number, number]) => {
    const from = await page
      .getByRole('separator', { name: label })
      .first()
      .evaluate((handle): [number, number] => {
        const box = handle.parentElement!.getBoundingClientRect();
        return handle.dataset.edge === 'top'
          ? [box.x + box.width / 2, box.top]
          : [handle.dataset.edge === 'right' ? box.right : box.left, box.y + box.height / 2];
      });
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 5 });
    await page.mouse.up();
  };
  await drag('Resize the sidebar', [380, 450]);
  await drag('Resize the addon panel', [800, 500]);
  const dragged = {
    sidebar: '0 0 379 900',
    toolbar: '380 0 1060 40',
    canvas: '380 40 1060 460',
    panel: '380 500 1060 400',
  };
  expect('after two drags', await boxes(page), dragged);
  // A size can be asked for that does not fit. What is remembered is what was on screen.
  await drag('Resize the sidebar', [1435, 450]);
  expect('a sidebar dragged past the window', (await remembered())['--nav-width'], '1340px');
  await drag('Resize the sidebar', [380, 450]);
  await page.reload();
  await page.getByTestId('panel').waitFor();
  expect('after a reload', await boxes(page), dragged);
  await page.context().close();
}

// 4. A narrow screen.
{
  const page = await open({
    width: 390,
    height: 844,
    remembered: { nav: 'hidden', '--nav-width': '420px' },
  });
  await page.goto(story);
  await page.getByRole('button', { name: 'Open navigation menu' }).waitFor();
  expect('narrow', await boxes(page), {
    sidebar: null,
    toolbar: '0 0 390 40',
    canvas: '0 40 390 764',
    panel: null,
  });
  expect(
    'narrow, the bar',
    await page.getByRole('button', { name: 'Open navigation menu' }).innerText(),
    'Example/Button/Primary',
  );
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  // What is behind a drawer cannot be reached, by the keyboard either: the attribute every browser knows.
  expect('narrow, behind the sidebar drawer', await inert(page), ['bar', 'main']);
  await page.getByTestId('sidebar').getByRole('treeitem', { name: 'Secondary' }).click();
  await page.waitForURL(/example-button--secondary/);
  // The drawer slides out; then it is gone.
  await page.getByTestId('sidebar').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Open addon panel' }).click();
  await page.getByRole('link', { name: 'Actions', exact: true }).click();
  expect(
    'narrow, the panel drawer stays open on another tab',
    await page.getByTestId('panel').isVisible(),
    true,
  );
  expect('narrow, behind the panel drawer', await inert(page), ['bar', 'canvas', 'toolbar']);
  // The story is under the dimmed page: a tap there closes the drawer and does not reach the story.
  await page.mouse.click(195, 300);
  await page.getByTestId('panel').waitFor({ state: 'hidden' });
  expect(
    'narrow, a tap outside does not reach the story',
    await page.evaluate(() =>
      document.querySelector('[data-testid="panel"]')!.textContent.includes('onClick ('),
    ),
    false,
  );
  expect('narrow, nothing is out of reach once the drawer is closed', await inert(page), []);
  // On a narrow screen key 1 opens the sidebar's drawer and gives it the focus at once.
  await page.getByRole('button', { name: 'Open navigation menu' }).focus();
  await page.keyboard.press('Digit1');
  expect(
    'narrow, key 1 opens the drawer and moves the focus into it',
    await page.evaluate(() => [
      document.documentElement.dataset.drawer ?? null,
      Boolean(document.activeElement?.closest('.turbobook-nav')),
    ]),
    ['nav', true],
  );
  await page.keyboard.press('Escape');
  // A window that grows wide has no drawers: nothing stays behind one.
  await page.getByRole('button', { name: 'Open addon panel' }).click();
  await page.setViewportSize({ width: 1000, height: 844 });
  await page
    .waitForFunction(() => !document.documentElement.dataset.drawer, null, { timeout: 2000 })
    .catch(() => {});
  expect(
    'a window that grows wide closes the drawer',
    [await page.evaluate(() => document.documentElement.dataset.drawer ?? null), await inert(page)],
    [null, []],
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open addon panel' }).click();
  await page.getByRole('button', { name: 'Close addon panel' }).click();
  await page.getByTestId('panel').waitFor({ state: 'hidden' });
  expect(
    'narrow, closing a drawer is not remembered as hiding',
    await page.evaluate(() => JSON.parse(localStorage.getItem('turbobook:layout')!).panel),
    undefined,
  );
  // A drawer belongs to the page it was opened on.
  await page.getByRole('button', { name: 'Open addon panel' }).click();
  await page.goBack();
  await page.waitForURL(/example-button--primary/);
  // The URL is there before the page is: the router shows a page once its answers have arrived.
  await page
    .waitForFunction(() => !document.documentElement.dataset.drawer, null, { timeout: 2000 })
    .catch(() => {});
  expect(
    'narrow, another page closes the panel drawer',
    await page.evaluate(() => document.documentElement.dataset.drawer ?? null),
    null,
  );
  await page.goto(`${base}/docs/example-button--docs`);
  expect(
    'narrow, no panel button on a page without a panel',
    await page.getByRole('button', { name: 'Open addon panel' }).isVisible(),
    false,
  );
  await page.context().close();
}

// 5. An address that is not there keeps the shell. A dev server renders the page for it. A static
// build has one page for every address it has no file for (`404.html`), which says that there is
// no such page, and then looks at its address itself.
{
  const page = await open();
  const response = await page.goto(`${base}/story/nope--nope`);
  const html = await response!.text();
  expect('unknown story, the answer is a 404', response!.status(), 404);
  expect(
    'unknown story, the first HTML has the shell around the message',
    [html.includes('class="turbobook-shell"'), html.includes('role="alert"')],
    [true, true],
  );
  // The dev server's API says what is not there. A file server has no such words: the address is named.
  const message = isStatic
    ? 'There is no answer at api/story/nope--nope.json.'
    : 'There is no story "nope--nope".';
  await page.getByRole('alert').filter({ hasText: message }).waitFor();
  expect(
    'unknown story, the address stays',
    new URL(page.url()).pathname.endsWith('/story/nope--nope'),
    true,
  );
  // The app's own Button: the shadcn/ui one is listed before it.
  await page.getByTestId('sidebar').getByRole('treeitem', { name: 'Button' }).last().click();
  await page.getByTestId('sidebar').getByRole('treeitem', { name: 'Primary' }).click();
  await page.getByTestId('canvas').waitFor();
  expect(
    'unknown story, hydration errors',
    await page.evaluate(() => window.__turbobookRecoverable),
    [],
  );
  // The same when the browser gets there by itself, as after a click on a row whose story is gone.
  await page.evaluate(() => window.__turbobookRouter.navigate({ to: '/story/nope--nope' }));
  await page.getByRole('alert').filter({ hasText: message }).waitFor();
  // An address no route of the manager has: a panel in the path, as it once was.
  await page.goto(`${base}/story/example-button--primary/controls`);
  await page.getByRole('alert').filter({ hasText: 'There is no such page.' }).waitFor();
  expect(
    'unknown address, the shell is around the message',
    await page.getByTestId('sidebar').isVisible(),
    true,
  );
  await page.context().close();
}

await browser.close();
console.log(JSON.stringify(out, null, 2));
process.exit(out.problems.length > 0 ? 1 : 0);
