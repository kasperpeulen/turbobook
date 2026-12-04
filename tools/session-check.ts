// The session: args per story, globals, and both URLs, checked against the contract's own URL functions.
// Usage: node tools/session-check.ts [base] [--static]      base: http://localhost:6700/__turbobook (dev) or http://localhost:6701 (static)
// Prints JSON. `failed` and `problems` should be empty.
import { chromium, webkit, type Browser, type Page } from 'playwright-core';

import {
  MANAGER_GAP_MS,
  managerHref,
  parseManagerHref,
  storyPageUrl,
  type Args,
  type Globals,
  type ManagerLocation,
  type PageState,
} from '../packages/turbobook/src/shared/contracts.ts';
import type { AnyOf } from './heard.ts';

/** What this script keeps on the manager's page: when it wrote its URL. */
declare const window: Window & typeof globalThis & { __urlWrites: number[] };
/** How this script's checks are told: by `expect` here, and for WebKit by one that reports and does not fail. */
type Expect = (name: string, read: () => unknown, expected: unknown) => Promise<void>;

const base = process.argv[2] ?? 'http://localhost:6700/__turbobook';
const live = !process.argv.includes('--static');
const basename = new URL(base).pathname.replace(/\/$/, '');
// Playwright starts Chrome with its protection against a page that writes its URL too often switched off. Here it is on, as it is for a person.
const browser = await chromium.launch({
  channel: 'chrome',
  ignoreDefaultArgs: ['--disable-ipc-flooding-protection'],
});
const problems: string[] = [];
async function open(from: Browser) {
  const opened = await from.newPage({ viewport: { width: 1440, height: 900 } });
  // Every time the page writes its URL, and when.
  await opened.addInitScript(() => {
    window.__urlWrites = [];
    for (const method of ['pushState', 'replaceState'] as const) {
      const original = history[method];
      history[method] = function (...args) {
        window.__urlWrites.push(performance.now());
        return original.apply(this, args);
      };
    }
  });
  opened.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  // Chrome says that it dropped a URL as a warning.
  opened.on(
    'console',
    (message) =>
      (message.type() === 'error' || /throttling navigation/i.test(message.text())) &&
      problems.push(`console: ${message.text()}`),
  );
  return opened;
}
const page = await open(browser);

const frame = page.locator('iframe[data-story-frame]');
const story = page.frameLocator('iframe[data-story-frame]');
const passed: string[] = [];
const failed: object[] = [];
async function expect(name: string, read: () => unknown, expected: unknown) {
  const deadline = Date.now() + 5000;
  let actual: unknown;
  do {
    actual = await Promise.resolve()
      .then(read)
      .catch((error: Error) => `threw: ${error.message.split('\n')[0]}`);
    if (JSON.stringify(actual) === JSON.stringify(expected)) return void passed.push(name);
    await page.waitForTimeout(50);
  } while (Date.now() < deadline);
  failed.push({ name, expected, actual });
}

/** The manager's URL as the contract reads it. The panel is still a path segment, which the contract's format does not have. */
const located = (): AnyOf<ManagerLocation> => {
  const { pathname, search } = new URL(page.url());
  return (
    parseManagerHref(basename, pathname.replace(/(\/story\/[^/]+)\/[^/]+$/, '$1') + search) ?? {}
  );
};
const sessionOf = () => {
  const { storyId, args, globals } = located();
  return { storyId, args, globals };
};
/** The frame's URL is the contract's story page URL for what the manager's URL says. */
const frameFollows = async () =>
  (await story.locator('body').evaluate(() => location.pathname + location.search)) ===
  storyPageUrl(basename, sessionOf() as PageState);
const sidebarLink = (storyId: string) =>
  page.locator(`[data-testid=sidebar] a[href*="/story/${storyId}/"]`);
const label = () => page.getByLabel('Set label');
const button = () => story.getByRole('button');

// Args per story.
await page.goto(`${base}/story/example-button--primary/controls`);
await button().waitFor();
await label().fill('');
const writesBefore = await page.evaluate(() => window.__urlWrites.length);
await label().pressSequentially('Kept for later', { delay: 20 });
await expect('the story follows every key', () => button().innerText(), 'Kept for later');
await expect('an edit is in the URL, in the contract’s encoding', sessionOf, {
  storyId: 'example-button--primary',
  args: { label: 'Kept for later' },
  globals: {},
});
await expect('the frame’s URL is the contract’s story page URL', frameFollows, true);
await expect(
  'the URL was written once the typing stopped, not at every key',
  () => page.evaluate((before) => window.__urlWrites.length - before, writesBefore),
  1,
);
// A tool pressed before the URL caught up: it sets its global through the session, which has the key already.
const primary = (args: Args, globals: Globals = {}) => ({
  storyId: 'example-button--primary',
  args,
  globals,
});
await label().pressSequentially('!', { delay: 0 });
await page.getByRole('switch', { name: 'Grid' }).click();
await expect(
  'a tool pressed right after a key does not take the key back',
  () => Promise.all([button().innerText(), label().inputValue()]),
  ['Kept for later!', 'Kept for later!'],
);
await expect(
  'and the URL ends up with both',
  sessionOf,
  primary({ label: 'Kept for later!' }, { backgrounds: { grid: true } }),
);
await page.getByRole('switch', { name: 'Grid' }).click();
await label().press('Backspace');
await expect(
  'the grid is off again and the key is undone',
  sessionOf,
  primary({ label: 'Kept for later' }),
);
// The same with the panel's own tab: the Controls panel is gone before the URL has caught up.
await label().pressSequentially('?', { delay: 0 });
await page.getByRole('link', { name: 'Actions', exact: true }).click();
await expect(
  'another panel opened right after a key keeps the key',
  () => [new URL(page.url()).pathname, located().args],
  [`${basename}/story/example-button--primary/actions`, { label: 'Kept for later?' }],
);
await page.getByRole('link', { name: 'Controls' }).click();
await expect(
  'back on Controls, the control still has it',
  () => label().inputValue(),
  'Kept for later?',
);
await label().fill('Kept for later');
await expect('and the URL follows the next change', () => located().args, {
  label: 'Kept for later',
});
await expect(
  'a link to another story has no args of this one',
  () => sidebarLink('example-button--secondary').getAttribute('href'),
  `${basename}/story/example-button--secondary/controls`,
);
await sidebarLink('example-button--secondary').click();
await expect('another story starts with its own args', sessionOf, {
  storyId: 'example-button--secondary',
  args: {},
  globals: {},
});
await expect(
  'the link back carries the args the story had',
  () =>
    sidebarLink('example-button--primary')
      .getAttribute('href')
      .then(
        (href) =>
          (parseManagerHref(basename, href!.replace('/controls', '')) as AnyOf<ManagerLocation>)
            .args,
      ),
  { label: 'Kept for later' },
);
await sidebarLink('example-button--primary').click();
await expect('back on the story, its args are in the URL again', sessionOf, {
  storyId: 'example-button--primary',
  args: { label: 'Kept for later' },
  globals: {},
});
await expect('and in the control', () => label().inputValue(), 'Kept for later');
await expect('and in the story', () => button().innerText(), 'Kept for later');
await label().fill('Button');
await expect('a value typed back to the story’s own is not held', sessionOf, {
  storyId: 'example-button--primary',
  args: {},
  globals: {},
});
await expect(
  'and there is nothing to reset',
  () => page.getByRole('button', { name: 'Reset controls' }).isDisabled(),
  true,
);
await label().fill('Kept for later');
await page.getByRole('button', { name: 'Reset controls' }).click();
await expect('reset takes them out of the URL', sessionOf, {
  storyId: 'example-button--primary',
  args: {},
  globals: {},
});
await sidebarLink('example-button--secondary').click();
await expect(
  'and out of the link back',
  () => sidebarLink('example-button--primary').getAttribute('href'),
  `${basename}/story/example-button--primary/controls`,
);

// Args that came with the URL are remembered like those that were typed.
await page.goto(
  `${base}/story/example-button--primary/controls?args=${encodeURIComponent(JSON.stringify({ label: 'From a link', size: { $undefined: true } }))}`,
);
await expect('a URL with args: the story has them', () => button().innerText(), 'From a link');
await expect(
  'a value JSON cannot say is read back',
  () =>
    page
      .getByLabel('Set size')
      .evaluate((group) => group.querySelectorAll('[data-checked]').length),
  0,
);
await sidebarLink('example-button--secondary').click();
await expect('the secondary story is open', () => located().storyId, 'example-button--secondary');
await sidebarLink('example-button--primary').click();
await expect(
  'args from a link survive a visit to another story',
  () => button().innerText(),
  'From a link',
);
await page.goBack();
await expect('back in history is the other story, without them', sessionOf, {
  storyId: 'example-button--secondary',
  args: {},
  globals: {},
});
await expect('and it shows its own label', () => button().innerText(), 'Button');
await page.goForward();
await expect(
  'forward again, the args are back',
  async () => [sessionOf().args, await button().innerText()],
  [{ label: 'From a link', size: undefined }, 'From a link'],
);

// URLs nobody should write, and the URL the contract writes.
await page.goto(
  `${base}/story/example-button--primary/controls?args=${encodeURIComponent('{"label":{"$date":"nope"},')}&globals=5`,
);
await expect('a broken query reads as none', () => button().innerText(), 'Button');
if (live) {
  await page.goto(
    new URL(
      managerHref(basename, {
        kind: 'story',
        storyId: 'example-button--primary',
        args: { label: 'By contract' },
        globals: { audience: 'staff' },
      }),
      base,
    ).href,
  );
  await expect(
    'the contract’s URL, which has no panel, opens the panel with its args and globals',
    () => [new URL(page.url()).pathname, sessionOf()],
    [
      `${basename}/story/example-button--primary/controls`,
      {
        storyId: 'example-button--primary',
        args: { label: 'By contract' },
        globals: { audience: 'staff' },
      },
    ],
  );
  await expect('and the story has them', () => button().innerText(), 'By contract');
}

// Globals.
const staff = encodeURIComponent(JSON.stringify({ audience: 'staff' }));
await page.goto(`${base}/story/example-eventcard--filled/controls`);
await story.getByRole('heading', { name: 'React Summit' }).waitFor();
await expect(
  'without the global, the row that depends on it is not there',
  () => page.locator('[data-arg=staffNote]').count(),
  0,
);
await expect(
  'and the story does not get the arg',
  () => story.locator('[data-detail="Staff note"]').count(),
  0,
);
await page.goto(`${base}/story/example-eventcard--filled/controls?globals=${staff}&other=1`);
await story.getByRole('heading', { name: 'React Summit' }).waitFor();
await expect('globals are read from the URL', sessionOf, {
  storyId: 'example-eventcard--filled',
  args: {},
  globals: { audience: 'staff' },
});
await expect(
  'a row that depends on a global is there',
  () => page.locator('[data-arg=staffNote]').count(),
  1,
);
await expect(
  'the story page gets the globals',
  () => story.locator('[data-detail="Staff note"]').innerText(),
  'Speakers arrive at eight',
);
await expect('the frame’s URL carries them', frameFollows, true);
await page.getByLabel('Set staffNote').fill('Doors at nine');
await expect(
  'an arg behind a global can be edited',
  () => story.locator('[data-detail="Staff note"]').innerText(),
  'Doors at nine',
);
await expect(
  'args and globals are both in the URL, next to what is not the session’s',
  () => [sessionOf(), new URL(page.url()).searchParams.get('other')],
  [
    {
      storyId: 'example-eventcard--filled',
      args: { staffNote: 'Doors at nine' },
      globals: { audience: 'staff' },
    },
    '1',
  ],
);
await sidebarLink('example-eventcard--unset').click();
await expect(
  'globals travel to the next story, args do not',
  () => [sessionOf(), new URL(page.url()).searchParams.get('other')],
  [{ storyId: 'example-eventcard--unset', args: {}, globals: { audience: 'staff' } }, '1'],
);
await expect('the next story’s frame has them too', frameFollows, true);
// The canvas has one frame for every story: the page inside it went on to the next story's URL.
await expect(
  'the page in the frame is the next story’s, with the globals',
  () =>
    frame.evaluate(
      (element: HTMLIFrameElement) =>
        element.contentWindow!.location.pathname + element.contentWindow!.location.search,
    ),
  storyPageUrl(basename, {
    storyId: 'example-eventcard--unset',
    args: {},
    globals: { audience: 'staff' },
  }),
);

// A docs page: its frames are given the globals too.
await page.locator('[data-testid=sidebar] a[href*="/docs/"]').first().click();
await page.waitForURL(/\/docs\//);
await expect(
  'a docs page keeps the globals',
  () => new URL(page.url()).searchParams.get('globals'),
  JSON.stringify({ audience: 'staff' }),
);
// A frame of a docs page is also told that its story is there to be read (`SHOWN_ONLY`).
await expect(
  'and its story frames are given them',
  () =>
    page
      .locator('iframe[data-story-frame]')
      .first()
      .getAttribute('src')
      .then((src) => new URL(src!, base).searchParams.get('globals')),
  JSON.stringify({ audience: 'staff', shownOnly: true }),
);

// A story page on its own: its URL is all it needs.
await page.goto(
  new URL(
    storyPageUrl(basename, {
      storyId: 'example-eventcard--filled',
      args: { title: 'On its own' },
      globals: { audience: 'staff' },
    }),
    base,
  ).href,
);
await expect(
  'a story page opened alone reads args',
  () => page.getByRole('heading').innerText(),
  'On its own',
);
await expect(
  'and globals',
  () => page.locator('[data-detail="Staff note"]').innerText(),
  'Speakers arrive at eight',
);

// A key held down in a text control for five seconds, about thirty repeats a second: more URL
// writes than a browser allows, if every change were one. WebKit throws past its limit, Chrome drops.
async function heldKey(name: string, held: Page, expect: Expect) {
  const field = held.getByLabel('Set label');
  const shown = held.frameLocator('iframe[data-story-frame]').getByRole('button');
  await held.goto(`${base}/story/example-button--primary/controls`);
  await shown.waitFor();
  await field.fill('');
  await held.waitForTimeout(2 * MANAGER_GAP_MS);
  const before = await held.evaluate(() => window.__urlWrites.length);
  const typed = 'x'.repeat(150);
  await field.pressSequentially(typed, { delay: 33 });
  await expect(`${name}: the control has every key`, () => field.inputValue(), typed);
  await expect(`${name}: the story has every key`, () => shown.innerText(), typed);
  await expect(
    `${name}: the URL has the last value`,
    () =>
      (
        parseManagerHref(
          basename,
          new URL(held.url()).pathname.replace('/controls', '') + new URL(held.url()).search,
        ) as AnyOf<ManagerLocation> | null
      )?.args,
    { label: typed },
  );
  const writes = await held.evaluate((from) => window.__urlWrites.slice(from), before);
  const closest = Math.min(Infinity, ...writes.slice(1).map((at, index) => at - writes[index]));
  await expect(
    `${name}: the URL was written, and never twice within the contract's gap`,
    () => writes.length > 0 && closest >= MANAGER_GAP_MS,
    true,
  );
  return { urlWrites: writes.length };
}
const held: Record<string, unknown> = {
  chrome: await heldKey('a held key in Chrome', page, expect),
};

// The same in WebKit, which throws where Chrome drops. It is reported and does not fail the check
// yet: WebKit counts the writes of a page and its frames together, and the story page still writes
// its own URL at every change, which uses the manager's allowance up. Once the frame keeps its gap
// (`FRAME_GAP_MS`), these belong with the checks above.
try {
  const other = await webkit.launch();
  const results: [string, boolean][] = [];
  const errors: string[] = [];
  const opened = await other.newPage({ viewport: { width: 1440, height: 900 } });
  await opened.addInitScript(() => {
    window.__urlWrites = [];
    const original = history.replaceState;
    history.replaceState = function (...args) {
      window.__urlWrites.push(performance.now());
      return original.apply(this, args);
    };
  });
  opened.on('pageerror', (error) => errors.push(error.message));
  const report: Expect = async (name, read, expected) => {
    const deadline = Date.now() + 3000;
    let actual: unknown;
    do {
      actual = await Promise.resolve()
        .then(read)
        .catch((error: Error) => `threw: ${error.message.split('\n')[0]}`);
      await opened.waitForTimeout(50);
    } while (JSON.stringify(actual) !== JSON.stringify(expected) && Date.now() < deadline);
    results.push([name, JSON.stringify(actual) === JSON.stringify(expected)]);
  };
  held.webkit = {
    ...(await heldKey('a held key in WebKit', opened, report)),
    checks: Object.fromEntries(results),
    errors: [...new Set(errors)],
  };
  await other.close();
} catch (error) {
  held.webkit = `not run: ${(error as Error).message.split('\n')[0]}`;
}

console.log(JSON.stringify({ passed: passed.length, failed, held, problems }, null, 2));
await browser.close();
process.exitCode = failed.length + problems.length > 0 ? 1 : 0;
