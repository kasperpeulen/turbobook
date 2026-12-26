// The toolbar: one list of tools on every page, and what a tool does to the story, the session and both URLs.
// Usage: node tools/toolbar-check.ts [base] [--static]      base: http://localhost:6700/__turbobook (dev) or http://localhost:6701 (static)
// Prints JSON. `failed` and `problems` should be empty.
import { chromium, type BrowserContextOptions } from 'playwright-core';

import {
  parseManagerHref,
  parseStoryPageUrl,
  storyPageUrl,
} from '../packages/turbobook/src/shared/contracts.ts';

const base = process.argv[2] ?? 'http://localhost:6700/__turbobook';
const live = !process.argv.includes('--static');
const basename = new URL(base).pathname.replace(/\/$/, '');

/** A layout shift, as Chrome reports it. Not in TypeScript's own types of the DOM. */
type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean };
/** What this script keeps on the manager's page: the size of every layout shift. */
declare const window: Window & typeof globalThis & { __shifts: number[] };

const browser = await chromium.launch({ channel: 'chrome' });
const problems: string[] = [];
const passed: string[] = [];
const failed: object[] = [];

async function open(options: BrowserContextOptions = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on(
    'console',
    (message) => message.type() === 'error' && problems.push(`console: ${message.text()}`),
  );
  return page;
}
let page = await open();

async function expect(name: string, read: () => unknown, expected: unknown) {
  const deadline = Date.now() + 5000;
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

const button = 'example-button--secondary';
const at = (path: string) => `${base}${path}`;
const toolbar = () => page.getByRole('toolbar');
/** A menu's button. Its name starts with the tool's title, and goes on with what is chosen where the toolbar shows that. */
const tool = (name: string) => toolbar().getByRole('button', { name: new RegExp(`^${name}\\b`) });
const flip = (name: string) => toolbar().getByRole('switch', { name, exact: true });
const choose = async (name: string, item: string) => {
  await tool(name).click();
  await page
    .getByRole(item.startsWith('Reset') ? 'menuitem' : 'menuitemradio', { name: item, exact: true })
    .click();
};
const frame = () => page.locator('iframe[data-story-frame]:not([data-loading])');
const story = () => page.frameLocator('iframe[data-story-frame]:not([data-loading])');
/** The globals the manager's URL holds, and those of the frame's own URL. Both are only what differs from the project's own. */
const held = () => parseManagerHref(basename, page.url())?.globals;
const sent = () =>
  frame()
    .evaluate((element: HTMLIFrameElement) => element.contentWindow!.location.href)
    .then((href) => parseStoryPageUrl(basename, href)?.globals);
/** The theme the preview file's decorator rendered: its element has the class `theme-<name>`. */
const themeOf = (element: Element | null) =>
  [...(element?.classList ?? [])].find((name) => name.startsWith('theme-'))?.slice(6);
/** What the story page did with them. */
const shown = () =>
  story()
    .locator('body')
    .evaluate((body) => {
      // The tool's own rule: the theme of a story can give the body a background too.
      const painted = document.adoptedStyleSheets
        .flatMap(({ cssRules }) => [...cssRules] as CSSStyleRule[])
        .find(({ selectorText }) => selectorText === 'body')?.style;
      return {
        theme: [...(body.querySelector('.theme')?.classList ?? [])]
          .find((name) => name.startsWith('theme-'))
          ?.slice(6),
        background: painted?.backgroundColor,
        grid: painted?.backgroundImage !== '',
        outline: document.documentElement.hasAttribute('data-turbobook-outline'),
      };
    });
const plain = { theme: 'light', background: '', grid: false, outline: false };
/** Every button and link of the toolbar that is on screen: its name, what it shows, where it is, and whether it is on or lit. */
const drawn = (target = page) =>
  target.getByRole('toolbar').evaluate((element) =>
    [...element.querySelectorAll<HTMLElement>('button, a')]
      .filter((part) => part.getClientRects().length > 0)
      .map((part) => {
        const { x, width } = part.getBoundingClientRect();
        return [
          part.getAttribute('aria-label'),
          part.innerText.trim(),
          Math.round(x),
          Math.round(width),
          part.getAttribute('aria-checked'),
          part.classList.contains('bg-accent'),
        ];
      }),
  );
const lit = async (name: string) =>
  (await drawn()).find(([label]) => (label as string).startsWith(name))?.[5];
const names = async (target = page) => (await drawn(target)).map(([name]) => name);

// ───────────── One list, from three places, on every page, and final in the first paint ─────────────

// A menu that shows what is chosen has it in its name too.
const TOOLS = [
  'Zoom: 100%',
  'Grid',
  'Background',
  'Viewport',
  'Measure',
  'Outline',
  'Theme: Light',
];
// The buttons about the story in the canvas. Its file opens in the editor where a server can do that.
const FRAME = [
  'Reload story',
  'Open the story page in a new tab',
  'Copy story link',
  ...(live ? ['Open in editor'] : []),
];
/** Zoom is Storybook's: a field and levels behind the percentage. */
const zoomTo = async (level: string) => {
  await tool('Zoom').click();
  await page.getByRole('button', { name: new RegExp(`^${level}`) }).click();
  await page.keyboard.press('Escape');
};
await page.goto(at(`/story/${button}`));
await story().getByRole('button').waitFor();
await expect(
  'a story page: the built-in tools, the addon’s, then the project’s, and then the buttons about the frame',
  names,
  [...TOOLS, ...FRAME, 'Enter full screen'],
);
await expect(
  'the menus that show what is chosen say the project’s own values',
  async () => (await drawn()).filter(([, text]) => text).map(([, text]) => text),
  ['100%', 'Light'],
);

const everyKindOfPage: [string, string, string[]][] = [
  ['a story page', `/story/${button}`, [...TOOLS, ...FRAME, 'Enter full screen']],
  ['a docs page', '/docs/example-button--docs', [...TOOLS, 'Enter full screen']],
  ['a settings page', '/settings/about', [...TOOLS, 'Enter full screen']],
  // A server reads the query and a file server cannot, and it has no page for a story that does not exist.
  ...(live
    ? ([
        ['a story that does not exist', '/story/nope--nope', [...TOOLS, 'Enter full screen']],
        [
          'a link with globals',
          `/story/${button}?globals=${encodeURIComponent(JSON.stringify({ theme: 'dark', backgrounds: { grid: true }, zoom: 1.5 }))}`,
          [
            'Zoom: 150%',
            'Grid',
            'Background',
            'Viewport',
            'Measure',
            'Outline',
            'Theme: Dark',
            ...FRAME,
            'Enter full screen',
          ],
        ],
      ] satisfies typeof everyKindOfPage)
    : []),
];
for (const [name, path, own] of everyKindOfPage) {
  // One browser for both loads, so both have the fonts at hand. First what the server sent, with
  // the manager's scripts never run; then the same page with them.
  const loaded = await open();
  loaded.removeAllListeners('console');
  await loaded.addInitScript(() => {
    window.__shifts = [];
    new PerformanceObserver((list) =>
      window.__shifts.push(
        ...(list.getEntries() as LayoutShift[])
          .filter((entry) => !entry.hadRecentInput)
          .map((entry) => entry.value),
      ),
    ).observe({ type: 'layout-shift', buffered: true });
  });
  await loaded.goto(at(path), { waitUntil: 'networkidle' });
  const scripts = /\.m?js(\?|$)|\/@m\/|\/@id\//;
  await loaded.route(scripts, (route) => route.abort());
  await loaded.reload({ waitUntil: 'load' });
  const first = await drawn(loaded);
  await expect(
    `${name}: the toolbar has its tools before any script ran`,
    () => first.map(([label]) => label),
    own,
  );
  await loaded.unroute(scripts);
  await loaded.reload({ waitUntil: 'networkidle' });
  await expect(
    `${name}: no tool appeared or moved after the first paint`,
    () => drawn(loaded),
    first,
  );
  await expect(
    `${name}: the browser saw no layout shift`,
    () => loaded.evaluate(() => window.__shifts),
    [],
  );
  await expect(
    `${name}: hydration found nothing to repair`,
    () => loaded.evaluate(() => window.__turbobookRecoverable),
    [],
  );
  await loaded.context().close();
}

// ───────────── A project's menu: the theme. A decorator in the preview file reads the global. ─────────────

await expect('the story starts with the project’s own globals', shown, plain);
await expect('which are in neither URL', async () => [held(), await sent()], [{}, {}]);
await choose('Theme', 'Dark');
await expect('a menu item sets the global: the decorator gets it', shown, {
  ...plain,
  theme: 'dark',
});
await expect(
  'the story is visibly another',
  () =>
    story()
      .locator('body')
      .evaluate((body) => getComputedStyle(body).backgroundColor),
  'rgb(27, 28, 29)',
);
await expect(
  'the toolbar says what is chosen, and its button is lit',
  async () => [
    await tool('Theme').innerText(),
    await tool('Theme').getAttribute('aria-label'),
    await lit('Theme'),
  ],
  ['Dark', 'Theme: Dark', true],
);
await expect('the manager’s URL holds it, and the frame’s', async () => [held(), await sent()], [
  { theme: 'dark' },
  { theme: 'dark' },
]);
await expect(
  'the frame’s URL is the contract’s story page URL',
  () =>
    frame().evaluate(
      (element: HTMLIFrameElement) =>
        element.contentWindow!.location.pathname + element.contentWindow!.location.search,
    ),
  storyPageUrl(basename, { storyId: button, args: {}, globals: { theme: 'dark' } }),
);
await expect(
  'the story’s own page is linked with it',
  () => toolbar().locator('a[aria-label="Open the story page in a new tab"]').getAttribute('href'),
  storyPageUrl(basename, { storyId: button, args: {}, globals: { theme: 'dark' } }),
);

await page.reload();
await expect('after a reload the story still has it', shown, { ...plain, theme: 'dark' });
await expect('and so does the toolbar', () => tool('Theme').innerText(), 'Dark');

// ───────────── Every later page ─────────────

await page
  .locator(
    '[data-testid=sidebar] :is(a[href$="/story/example-button--primary"], a[href*="/story/example-button--primary?"])',
  )
  .click();
await page.waitForURL(/example-button--primary/);
await expect('another story gets the global', shown, { ...plain, theme: 'dark' });
await page.locator('[data-testid=sidebar] a[href*="/docs/example-button--docs"]').click();
await page.waitForURL(/\/docs\//);
await expect('a docs page keeps it in its URL', held, { theme: 'dark' });
// A frame of a docs page is also told that its story is there to be read (`SHOWN_ONLY`).
await expect(
  'and every story frame of the page is given it',
  () =>
    page
      .locator('iframe[data-story-frame]')
      .evaluateAll((frames: HTMLIFrameElement[]) =>
        frames.map((element) => new URL(element.src).searchParams.get('globals')),
      )
      .then((all) => [all.length > 1, [...new Set(all)]]),
  [true, [JSON.stringify({ theme: 'dark', shownOnly: true })]],
);
await expect(
  'the first of them shows it',
  () =>
    page
      .locator('iframe[data-story-frame]')
      .first()
      .contentFrame()
      .locator('.theme')
      .evaluate(themeOf),
  'dark',
);
await flip('Outline').click();
await expect(
  'a tool on a docs page reaches the frames that are already there',
  () =>
    page
      .locator('iframe[data-story-frame]')
      .first()
      .contentFrame()
      .locator('html')
      .getAttribute('data-turbobook-outline'),
  '',
);
await flip('Outline').click();
await expect(
  'a story of a docs page is linked with the globals',
  () =>
    page
      .locator('[data-testid=docs-story] a[target=_blank]')
      .first()
      .getAttribute('href')
      .then((href) => parseStoryPageUrl(basename, href!)?.globals),
  { theme: 'dark' },
);
await page.goto(at(`/settings/about${new URL(page.url()).search}`));
await expect(
  'a settings page has the toolbar, with what is chosen',
  () => tool('Theme').innerText(),
  'Dark',
);
await choose('Theme', 'Light');
await expect('choosing the project’s own value takes the global out again', held, {});
await expect('and the button is not lit', () => lit('Theme'), false);
await page.keyboard.press('Alt+KeyS');
await expect(
  'with the sidebar hidden, a settings page has the way back',
  () => toolbar().getByRole('button', { name: 'Show sidebar' }).isVisible(),
  true,
);
await toolbar().getByRole('button', { name: 'Show sidebar' }).click();
await expect('and it works', () => page.getByTestId('sidebar').isVisible(), true);

// ───────────── The built-in tools are tools like any other ─────────────

await page.goto(at(`/story/${button}`));
await story().getByRole('button').waitFor();
await flip('Grid').click();
await expect('grid: the story page paints it', shown, { ...plain, grid: true });
await expect('grid: the switch is on', () => flip('Grid').getAttribute('aria-checked'), 'true');
await tool('Background').click();
await expect(
  'a menu without an item for the project’s own value has "Reset", which has nothing to do yet',
  () => page.getByRole('menuitem', { name: 'Reset background' }).getAttribute('aria-disabled'),
  'true',
);
await page.getByRole('menuitemradio', { name: 'dark' }).click();
await expect('background: the story page paints the colour of the option its key names', shown, {
  ...plain,
  grid: true,
  background: 'rgb(51, 51, 51)',
});
await expect('both are one global in the URL, as Storybook has it', held, {
  backgrounds: { value: 'dark', grid: true },
});
await flip('Grid').click();
await choose('Background', 'Reset background');
await expect('a switch that is off and a menu that is reset are out of the URL', held, {});
await expect('and out of the story', shown, plain);

await choose('Viewport', 'Small mobile');
await expect(
  'viewport: the frame has the size that is the item’s value',
  () => frame().evaluate((element: HTMLElement) => [element.offsetWidth, element.offsetHeight]),
  [322, 570],
);
await expect('viewport: the toolbar names it', () => tool('Viewport').innerText(), 'Small mobile');
await zoomTo('200%');
await expect(
  'zoom: the frame is zoomed',
  () => frame().evaluate((element) => getComputedStyle(element).zoom),
  '2',
);
await expect(
  'both are in the URL: the viewport as the key of its option, the zoom as itself',
  held,
  {
    viewport: { value: 'mobile1' },
    zoom: 2,
  },
);
// Storybook's keys: ⌥ - zooms out a step, ⌥ 0 goes back to 100%, which no URL holds.
await toolbar().click({ position: { x: 600, y: 20 } });
await page.keyboard.press('Alt+Minus');
await expect('zoom: ⌥ - goes a step out', () => held()?.zoom, 1.5);
await page.keyboard.press('Alt+Digit0');
await expect('zoom: ⌥ 0 goes back to 100%, which no URL holds', () => held()?.zoom, undefined);
await choose('Viewport', 'Desktop');
await expect(
  'a viewport wider than the canvas starts at its left edge, where scrolling reaches all of it',
  () =>
    page
      .getByTestId('canvas')
      .evaluate(
        (canvas) =>
          canvas.querySelector('iframe')!.getBoundingClientRect().left >=
          canvas.getBoundingClientRect().left,
      ),
  true,
);
await choose('Viewport', 'Reset viewport');
await expect(
  'and out again',
  async () => [held(), await frame().evaluate((element) => getComputedStyle(element).zoom)],
  [{}, '1'],
);

// ───────────── An addon's tool: measure ─────────────

await flip('Measure').click();
await expect('measure: the switch sets Storybook’s global', () => held()?.measureEnabled, true);
// The pointer on the story's button: its boxes, and the size of its content.
// A box of an element in the frame is where it is on the page.
const target = await story().getByRole('button').first().boundingBox();
await page.mouse.move(target!.x + 4, target!.y + 4, { steps: 3 });
await expect(
  'measure: the story page draws the element’s boxes, and its size',
  () =>
    story()
      .locator('.turbobook-measure > div')
      .evaluateAll((boxes) => [boxes.length, /\d+ x \d+/.test(boxes.at(-1)?.textContent ?? '')]),
  [4, true],
);
await flip('Measure').click();
await expect(
  'measure: off, nothing is drawn',
  () => story().locator('.turbobook-measure > div').count(),
  0,
);

// ───────────── Copy story link ─────────────

await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
await toolbar().getByRole('button', { name: 'Copy story link' }).click();
await expect(
  'copy story link: the manager’s URL, which is the whole state of the page',
  () => page.evaluate(() => navigator.clipboard.readText()),
  page.url(),
);

// ───────────── An addon's tool: outline ─────────────

await flip('Outline').click();
await expect('the addon’s switch sets its global, and its decorator reads it', shown, {
  ...plain,
  outline: true,
});
await expect(
  'the story is outlined',
  () =>
    story()
      .getByRole('button')
      .evaluate((element) => getComputedStyle(element).outlineStyle),
  'solid',
);
await flip('Outline').click();
await expect('and not when it is off', shown, plain);

// ───────────── What a story holds itself, and "Reload story" ─────────────

await page.goto(at('/story/fixture-deep-deeper-deepest-counter--default'));
const count = story().getByRole('button');
await count.click();
await count.click();
await expect('a story that counts its clicks', () => count.innerText(), 'Count: 2');
await zoomTo('200%');
await flip('Grid').click();
await choose('Theme', 'Dark');
await expect(
  'a tool shows the story again and leaves what the story holds itself',
  async () => [await count.innerText(), (await shown()).grid],
  ['Count: 2', true],
);
await toolbar().getByRole('button', { name: 'Reload story' }).click();
await expect(
  'reload story runs the story again, with the globals it had',
  async () => [await count.innerText(), (await shown()).theme],
  ['Count: 0', 'dark'],
);
await zoomTo('100%');
await count.click();
// ⌥ R does the same, from the manager and from inside the story alike.
await count.press('Alt+KeyR');
await expect('⌥ R reloads the story too', () => count.innerText(), 'Count: 0');
await flip('Grid').click();
await choose('Theme', 'Light');

// ───────────── A link someone shares ─────────────

const shared = { theme: 'dark', backgrounds: { value: 'light' }, outline: true };
await page.context().close();
page = await open();
await page.goto(at(`/story/${button}?globals=${encodeURIComponent(JSON.stringify(shared))}`));
await expect('a shared link: the story has its globals', shown, {
  theme: 'dark',
  background: 'rgb(248, 248, 248)',
  grid: false,
  outline: true,
});
await expect(
  'and the toolbar shows them',
  async () => [await tool('Theme').innerText(), await flip('Outline').getAttribute('aria-checked')],
  ['Dark', 'true'],
);
// A link may name a value that is the project's own. Nothing differs, so nothing is lit.
await page.goto(
  at(`/story/${button}?globals=${encodeURIComponent(JSON.stringify({ theme: 'light', zoom: 1 }))}`),
);
await story().getByRole('button').waitFor();
await expect(
  'a link that names the project’s own values lights no button',
  async () => [await lit('Theme'), await lit('Zoom')],
  [false, false],
);

// A switch that the project starts as on. No project here does, so what the server read from the
// preview file is changed on its way to the browser: it is in the page, among the answers the page
// was rendered from, written as a script, and its `initialGlobals` are where every global starts.
// The server drew the switch as off, and hydration leaves an attribute as it is, so what the switch
// says counts from the first click on.
const started = await open();
await started.route(new RegExp(`/story/${button}$`), async (route) => {
  const response = await route.fetch();
  const page = await response.text();
  // The answers are written by the router's serializer, which may name an object to refer to it again: `initialGlobals:$R[75]={`.
  const body = page.replace(
    /initialGlobals:(\$R\[\d+\]=)?\{/,
    'initialGlobals:$1{backgrounds:{grid:!0},',
  );
  if (body === page)
    problems.push(
      'the page has no `initialGlobals` to change: this check of a switch that starts on tests nothing',
    );
  await route.fulfill({ response, body });
});
await started.goto(at(`/story/${button}`), { waitUntil: 'networkidle' });
const grid = started.getByRole('switch', { name: 'Grid' });
const gridOf = async () => [
  await grid.getAttribute('aria-checked'),
  parseManagerHref(basename, started.url())?.globals,
];
await grid.click();
await expect(
  'a switch that the project starts as on can be switched off: the session holds `false`',
  gridOf,
  ['false', { backgrounds: { grid: false } }],
);
await grid.click();
await expect('and on again, which is the project’s own and held nowhere', gridOf, ['true', {}]);
await started.context().close();

// A story page opened alone has the project's globals without being told, and its URL's on top.
await page.goto(at(`/preview/${button}/`));
await expect(
  'a story page alone starts with the project’s own globals',
  () => page.locator('.theme').evaluate(themeOf),
  'light',
);
await page.goto(
  new URL(
    storyPageUrl(basename, {
      storyId: button,
      args: {},
      globals: { theme: 'dark', backgrounds: { grid: true } },
    }),
    base,
  ).href,
);
await expect(
  'and takes those of its URL',
  () =>
    page
      .locator('.theme')
      .evaluate((element) => [
        [...element.classList].find((name) => name.startsWith('theme-'))!.slice(6),
        getComputedStyle(document.body).backgroundImage !== 'none',
      ]),
  ['dark', true],
);

// ───────────── A narrow screen ─────────────

await page.context().close();
page = await open({ viewport: { width: 390, height: 844 } });
await page.goto(at(`/story/${button}`));
await story().getByRole('button').waitFor();
await expect('narrow: the tools are there, without the layout buttons', names, [
  ...TOOLS,
  ...FRAME,
]);
await expect(
  'narrow: the page is not wider than the screen',
  () => page.evaluate(() => document.documentElement.scrollWidth),
  390,
);
await choose('Theme', 'Dark');
await expect('narrow: a menu works', shown, { ...plain, theme: 'dark' });
await choose('Viewport', 'Small mobile');
await expect(
  'narrow: a viewport has its own width, and nothing around it',
  () =>
    page
      .getByTestId('canvas')
      .locator('iframe')
      .evaluate((frame) => {
        const { left, top, width } = frame.getBoundingClientRect();
        return [left, top - frame.parentElement!.getBoundingClientRect().top, width];
      }),
  [35, 0, 320],
);

await browser.close();
console.log(JSON.stringify({ passed: passed.length, failed, problems }, null, 1));
process.exitCode = failed.length + problems.length > 0 ? 1 : 0;
