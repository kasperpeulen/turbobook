// Stories that are pages of a whole app (`@turbobook/tanstack-cloudflare`), on their own story pages,
// of a dev server or a static build: the example app's own tests see them in Vitest's page only.
// Usage: PROJECT=examples/tanstack-cloudflare PORT=6730 pnpm node tools/dev.ts
//        PROJECT=examples/tanstack-cloudflare pnpm node tools/app-check.ts [base] [--static] [--browser chrome|webkit]
// WEBKIT_SERVER=ws://… is a Playwright server with WebKit, for a machine that has none of its own.
import { rmSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { chromium, webkit, type Locator } from 'playwright-core';

import {
  APP_HEIGHT,
  managerHref,
  reports,
  type RenderFact,
} from '../packages/turbobook/src/shared/contracts.ts';
import type { Heard } from './heard.ts';
import { project } from './project.ts';

declare const window: Window & typeof globalThis & { __ended: string[]; __busy: Set<string> };

const args = process.argv.slice(2);
const isStatic = args.includes('--static');
const origin = args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6730/__turbobook';
const base = new URL(origin).pathname.replace(/\/$/, '');
const server = process.env.WEBKIT_SERVER;
const browser = await (args[args.indexOf('--browser') + 1] !== 'webkit'
  ? chromium.launch({ channel: 'chrome' })
  : server
    ? webkit.connect(server)
    : webkit.launch());
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const problems: string[] = [];
const expect = (name: string, actual: unknown, expected: unknown) =>
  actual !== expected &&
  problems.push(`${name}: ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
const uncaught = (error: Error) => problems.push(`an error nobody caught: ${error.message}`);
page.on('pageerror', uncaught);
/** Files that the browser itself stopped loading, as the page that asked for them was left. */
const stopped = new Set<string>();
page.on('requestfailed', (request) => {
  if (/cancel|abort/i.test(request.failure()?.errorText ?? ''))
    stopped.add(new URL(request.url()).pathname);
});

// How every run ended, as the manager hears it, and which documents have one under way.
await page.addInitScript((kind) => {
  window.__ended = [];
  window.__busy = new Set();
  window.addEventListener('message', ({ data }: MessageEvent<Heard>) => {
    const { phase } = (data?.kind === kind ? data.value : {}) as Partial<RenderFact>;
    const ended = phase === 'played' || phase === 'failed';
    if (ended) window.__ended.push(`${data.storyId} ${phase}`);
    if (ended) window.__busy.delete(data.doc);
    else if (phase) window.__busy.add(data.doc);
  });
}, reports.render.kind);
const app = page.frameLocator('iframe');
const ended = async (act: () => Promise<unknown>) => {
  await page.evaluate(() => void (window.__ended = []));
  await act();
  const last = () => page.evaluate(() => window.__ended.at(-1));
  await page.waitForFunction(() => window.__ended?.length > 0, undefined, { timeout: 10_000 });
  // In Safari a document that the manager sends on while it loads says that it failed, and goes.
  if ((await last())?.endsWith('failed')) await page.waitForTimeout(500);
  return last();
};
const open = (name: string) => () => page.getByRole('treeitem', { name, exact: true }).click();
const heading = () => app.getByRole('heading', { level: 1 }).textContent();
/** Waits for a text of the app, and says whether it came. */
const shows = (text: string) =>
  app
    .getByText(text)
    .waitFor({ timeout: 10_000 })
    .then(
      () => true,
      () => false,
    );

/**
 * Waits until no app is loading any more, also the one in the canvas that is out of sight: Safari
 * says of a file it stops loading that it failed. A run that never ends is not waited for.
 */
const quiet = () =>
  page.waitForFunction(() => !window.__busy?.size, undefined, { timeout: 2000 }).catch(() => {});
/** Leaves for another page, or loads this one again, when that stops nothing. */
const goto = async (href: string) => {
  await quiet();
  await page.goto(href);
};
const reload = async () => {
  await quiet();
  await page.reload();
};

// A page of the app, with the database it was given, and the play function that used it.
const visit = (storyId: string) => () =>
  goto(new URL(managerHref(base, { kind: 'story', storyId, args: {}, globals: {} }), origin).href);
expect('the first story', await ended(visit('notes--one-note')), 'notes--one-note played');
expect('its page', await heading(), 'Groceries');

// Another story takes its place, in the same document: another page, and a database of its own.
expect('a switch', await ended(open('Empty')), 'notes--empty played');
expect('nothing of the story before', await shows('There are no notes yet.'), true);

// The app is the app: its router, its server functions, its database.
await app.getByLabel('Title').fill('Written by hand');
await app.getByRole('button', { name: 'Add a note' }).click();
expect('a note that was added', await shows('Nothing is written here yet.'), true);
await app.getByRole('link', { name: 'All notes' }).click();
expect('and is in the list', await shows('Written by hand'), true);
expect(
  'the manager stays where it was',
  new URL(page.url()).pathname,
  `${base}/story/notes--empty`,
);

// The address bar goes along, and leads elsewhere in the same app: its database is as it was left.
const bar = page.getByRole('textbox', { name: 'Address in the app' });
/** Waits until the address bar says this, and gives what it says. */
const at = async (address: string) => {
  for (let tries = 0; tries < 100 && (await bar.inputValue()) !== address; tries++)
    await page.waitForTimeout(50);
  return bar.inputValue();
};
expect('the address after a link', await at('/'), '/');
await bar.fill('notes/1?from=bar#top');
await bar.press('Enter');
expect('an address that is typed', await shows('Nothing is written here yet.'), true);
expect('and what the bar makes of it', await at('/notes/1?from=bar#top'), '/notes/1?from=bar#top');
await page.evaluate(() => history.back());
expect('Back, in the app', await shows('Written by hand'), true);
expect('and in the bar', await at('/'), '/');
// From another page than the one it sends you to, so that the bar has to say something new.
await bar.fill('/notes/1');
await bar.press('Enter');
await shows('Nothing is written here yet.');
await bar.fill('/profile');
await bar.press('Enter');
expect('a page that sends you elsewhere', await at('/'), '/');
expect('and the page', await shows('Add a note'), true);
await bar.fill('/half-typed');
await bar.press('Escape');
expect('Escape', await bar.inputValue(), '/');

// On a phone it has a row of its own, under the tools, which stay where they were.
const box = async (locator: Locator) => (await locator.boundingBox())!;
const zoom = page.getByRole('button', { name: /^Zoom/ });
const before = await box(zoom);
await page.setViewportSize({ width: 390, height: 800 });
await page.waitForTimeout(200);
const [phone, tool] = [await box(bar), await box(zoom)];
expect('the bar on a phone is under the tools', phone.y >= tool.y + tool.height, true);
expect('and as wide as the screen', phone.width > 300, true);
expect('the tools stay in their row', tool.y, before.y);
expect(
  'the app is under the bar',
  (await box(page.locator('iframe'))).y >= phone.y + phone.height,
  true,
);
// On its side, the panel leaves room for the app under the two rows.
await page.setViewportSize({ width: 780, height: 360 });
await page.waitForTimeout(200);
expect(
  'the app on a phone on its side',
  (await box(page.getByTestId('canvas'))).height >= 40,
  true,
);
// With the panel at the right, the bar stays at its left.
await page.setViewportSize({ width: 1000, height: 800 });
await page.getByRole('button', { name: 'Move addon panel to the right' }).click();
await page.waitForTimeout(200);
const [beside, panel] = [await box(bar), await box(page.getByTestId('panel'))];
expect('the bar next to a panel', beside.x + beside.width <= panel.x, true);
await page.getByRole('button', { name: 'Move addon panel to the bottom' }).click();
if (!isStatic) {
  // What is no page leaves the app where it is, which it says as an error, and the bar says so in the end.
  page.off('pageerror', uncaught);
  await bar.fill('/@vite/client');
  await bar.press('Enter');
  expect('an address that is no page', await at('/'), '/');
  page.on('pageerror', uncaught);
}
await page.setViewportSize({ width: 1440, height: 900 });

// Reload runs the story again, from wherever the app is, and what was typed goes.
await ended(() => page.getByRole('button', { name: 'Reload story' }).click());
expect('a reload', await shows('There are no notes yet.'), true);

// A tool of the canvas leaves the app as it is, also its address.
await app.getByLabel('Title').fill('Half a title');
await page
  .getByRole('button', { name: /background/i })
  .first()
  .click();
await page.getByRole('menuitemradio', { name: 'Dark' }).click();
await page.waitForTimeout(300);
expect('the text in a form', await app.getByLabel('Title').inputValue(), 'Half a title');
expect('its address', new URL(page.frames()[1].url()).pathname, '/');
expect('and in the bar', await bar.inputValue(), '/');

// A story that is left before its page is there does not come back.
await open('Not Found')();
await ended(open('One Note'));
await page.waitForTimeout(500);
expect('the last one that was asked for', await heading(), 'Groceries');

// Shown anew it is as it was.
expect('back', await ended(open('Empty')), 'notes--empty played');
expect('without the note', await shows('There are no notes yet.'), true);

// The url is an arg, so Controls opens another page.
await ended(open('One Note'));
await page.getByRole('textbox', { name: 'url' }).fill('/');
expect('another url', await shows('Add a note'), true);

// Typed key by key, every key opens a page, and the field keeps the focus through all of them.
await ended(visit('notes--one-note'));
await page.getByRole('textbox', { name: 'url' }).fill('/');
await page.keyboard.type('nowhere', { delay: 50 });
expect(
  'a url that is typed',
  await page.getByRole('textbox', { name: 'url' }).inputValue(),
  '/nowhere',
);
expect('and its page', await shows('There is no such page'), true);

// The app can have a page at an address like a story page's own: it stays there.
await page.getByRole('textbox', { name: 'url' }).fill('/preview/123');
await page.waitForTimeout(800);
await page
  .getByRole('button', { name: /background/i })
  .first()
  .click();
await page.getByRole('menuitemradio', { name: 'Dark' }).click();
await page.waitForTimeout(300);
expect('a page of the app at /preview', new URL(page.frames()[1].url()).pathname, '/preview/123');
await app.locator('body').evaluate(() => location.assign('/preview/456'));
await page.waitForTimeout(500);
expect('and the next one', new URL(page.frames()[1].url()).pathname, '/preview/456');

// A background that was chosen before is painted on the app's own body, also on its next page.
const background = () =>
  app.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor);
await ended(() =>
  goto(
    new URL(
      managerHref(base, {
        kind: 'story',
        storyId: 'notes--one-note',
        args: {},
        globals: { backgrounds: { value: 'dark' } },
      }),
      origin,
    ).href,
  ),
);
expect('a background', await background(), 'rgb(51, 51, 51)');
await app.locator('body').evaluate(() => location.assign('/'));
expect('a page the browser loads', await shows('Add a note'), true);
expect('its background', await background(), 'rgb(51, 51, 51)');

/** Dev only: what a story leaves behind, of stories that are written for it. */
async function leavesNothing() {
  // Stories no app would have: one that waits, one whose loader fails, one whose page is slow to say.
  // They are there for as long as this check runs.
  const written = path.join(project, 'stories/app-check.stories.ts');
  await writeFile(
    written,
    `// Written by tools/app-check.ts, and gone when it ends.
import { env } from 'cloudflare:workers';

import preview from '../.turbobook/preview.ts';

const meta = preview.meta({ title: 'App Check', args: { url: '/' } });
const write = (title: string) =>
  env.DB.prepare("insert into notes (title, body) values (?, '')").bind(title).run();
const told = (name: string) =>
  new Promise((resolve) => window.addEventListener(name, resolve, { once: true }));

export const Waits = meta.story({
  beforeEach: async () => {
    await told('go-on');
    await write('Left behind by a story that waited');
  },
});
export const FailsToLoad = meta.story({
  loaders: async () => {
    localStorage.setItem('left', 'behind');
    await write('Left behind by a loader');
    throw new Error('This loader fails.');
  },
});
export const FailsWhileAnotherLoads = meta.story({
  loaders: [
    async () => {
      throw new Error('This loader fails.');
    },
    async () => {
      await told('go-on');
      await write('Left behind by the other loader');
    },
  ],
});
export const Leaves = meta.story({
  play: async ({ canvas }) => {
    location.assign('/notes/404');
    // Found because the page changed, and not because the time for another try had come.
    await canvas.findByRole('heading', { name: 'There is no such page' }, { interval: 5000 });
  },
});
export const Slow = meta.story({
  render: async ({ url }) => {
    await told('go-on');
    return { url };
  },
});
export const Plain = meta.story({});
`,
    // Not over a file that someone else has there.
    { flag: 'wx' },
  );
  process.on('exit', () => rmSync(written, { force: true }));
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.once(signal, () => process.exit(1));
  for (let tries = 0; tries < 100; tries++) {
    const rows = await fetch(`${origin}/api/sidebar.json`).then((response) => response.text());
    if (rows.includes('app-check--plain')) break;
    await page.waitForTimeout(100);
  }
  const goOn = () =>
    app.locator('body').evaluate(() => void window.dispatchEvent(new Event('go-on')));
  const none = async (name: string) => {
    expect(`${name}: the list`, await shows('There are no notes yet.'), true);
    expect(`${name}: nothing is left behind`, await app.getByText('Left behind').count(), 0);
  };

  // A story that is passed over while it loads does not hide the one before it, which is still busy.
  await visit('app-check--waits')();
  await app.locator('body').waitFor({ state: 'attached' });
  await page.waitForTimeout(500);
  let load = () => {};
  const loading = new Promise<void>((resolve) => (load = resolve));
  await page.route('**/preview/app-check--slow/entry.js*', async (route) => {
    await loading;
    await route.continue().catch(() => {});
  });
  await open('Slow')();
  await page.waitForTimeout(50);
  await ended(open('Plain'));
  await goOn();
  await page.waitForTimeout(200);
  load();
  await page.unroute('**/preview/app-check--slow/entry.js*');
  // The browser loads the list once more, from the database.
  await app.locator('body').evaluate(() => location.assign('/'));
  await page.waitForTimeout(300);
  await none('after two quick switches');

  // What a loader did before it failed is gone for the next story.
  expect(
    'a loader that fails',
    await ended(open('Fails To Load')),
    'app-check--fails-to-load failed',
  );
  await ended(open('Plain'));
  await none('after a loader that failed');
  expect(
    'and in the storage',
    await app.locator('body').evaluate(() => localStorage.getItem('left')),
    null,
  );

  // One of two loaders fails, and the other is still busy when the next story is asked for.
  await open('Fails While Another Loads')();
  await page.waitForTimeout(300);
  await ended(open('Plain'));
  await goOn();
  await page.waitForTimeout(200);
  await app.locator('body').evaluate(() => location.assign('/'));
  await page.waitForTimeout(300);
  await none('after a loader that was still busy');

  // A query that waits sees the page the browser loads meanwhile.
  expect('a query over two pages', await ended(open('Leaves')), 'app-check--leaves played');

  // A background that is chosen while the page is on its way.
  await visit('app-check--slow')();
  await page.waitForTimeout(500);
  await page
    .getByRole('button', { name: /background/i })
    .first()
    .click();
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  await ended(goOn);
  expect('a background chosen while a page loads', await background(), 'rgb(51, 51, 51)');
}
if (!isStatic) await leavesNothing();

// A docs page has several apps at once, each with a database of its own.
await goto(new URL(`${base}/docs/map--docs`, origin).href);
const pages = {
  'notes--one-note': 'Groceries',
  'notes--empty': 'Notes',
  'profile--profile': 'Notes',
  'profile--of-ada': 'Hello, Ada',
  'notes--not-found': 'There is no such page',
};
for (const [storyId, title] of Object.entries(pages)) {
  const frame = page.locator(`iframe[data-story-frame="${storyId}"]`);
  await frame.scrollIntoViewIfNeeded();
  const found = await frame
    .contentFrame()
    .getByRole('heading', { level: 1, name: title })
    .waitFor({ timeout: 10_000 })
    .then(
      () => true,
      () => false,
    );
  expect(`${storyId} on a docs page`, found, true);
}
// More frames than a browser has connections to one host, and there is still one for the manager.
const answered = await page.evaluate(
  (url) => fetch(url, { signal: AbortSignal.timeout(3000) }).then(({ ok }) => ok, String),
  `${origin}/api/sidebar.json`,
);
expect('the server next to a page full of apps', answered, true);

// Every app has a window of one height, also where nobody knew that before it was shown.
const frameHeight = (storyId: string) =>
  page.locator(`iframe[data-story-frame="${storyId}"]`).evaluate((frame) => frame.clientHeight);
for (const storyId of Object.keys(pages))
  expect(`the window of ${storyId}`, await frameHeight(storyId), APP_HEIGHT);

const own = page.locator('iframe[data-story-frame="map--docs-inline-1"]');
await own.scrollIntoViewIfNeeded();
expect(
  "the author's own JSX on it",
  await own.contentFrame().locator('p').first().textContent({ timeout: 10_000 }),
  'Bread and tulips.',
);

// A docs page that is a story file (`*.docs.tsx`): a diagram of React next to a page of the app, and
// a link in a sentence, which keeps the document and the session.
const HOW = 'how-it-works-adding-a-note';
const drawn = (story: string) => page.frameLocator(`iframe[data-story-frame="${HOW}--${story}"]`);
/** Both stories have run to their end. Not left before: Safari says of a file it stops loading that it failed. */
const bothRan = () =>
  page.waitForFunction(
    (ids) => ids.every((id) => window.__ended.includes(`${id} played`)),
    [`${HOW}--who-calls-whom`, `${HOW}--try-it`],
    { timeout: 10_000 },
  );
await goto(new URL(`${base}/docs/${HOW}--docs`, origin).href);
await bothRan();
await drawn('who-calls-whom').getByText('The Worker').waitFor();
await drawn('try-it').getByRole('heading', { level: 1, name: 'Notes' }).waitFor();
// A frame is as tall as what is in it, and a diagram has a font to read.
expect('the window of an app next to it', await frameHeight(`${HOW}--try-it`), APP_HEIGHT);
// An app that is a little taller than its window scrolls: the end of it can be reached.
const overflow = await drawn('try-it')
  .locator('html')
  .evaluate(async (html) => {
    html.style.height = `${window.innerHeight + 20}px`;
    await new Promise((resolve) => setTimeout(resolve, 200));
    const said = `${html.scrollHeight - window.innerHeight} ${getComputedStyle(html).overflowY}`;
    html.style.height = '';
    return said;
  });
expect('an app a little taller than its window', overflow, '20 visible');
const [diagram, content, font] = await page
  .locator(`iframe[data-story-frame="${HOW}--who-calls-whom"]`)
  .evaluate((frame: HTMLIFrameElement) => {
    const { body } = frame.contentDocument!;
    return [frame.clientHeight, body.offsetHeight, getComputedStyle(body).fontFamily];
  });
expect('the height of a diagram', diagram, content);
expect('its font', font, 'system-ui, sans-serif');
expect('a docs page has no address bar', await bar.count(), 0);
// A story as tall as its window, and a bit, gets that height once: its frame does not grow with it.
const room = (minHeight: string) =>
  drawn('who-calls-whom')
    .locator('#turbobook-root')
    .evaluate((root, minHeight) => void (root.style.minHeight = minHeight), minHeight);
const grown = () => frameHeight(`${HOW}--who-calls-whom`);
await room('calc(100vh + 4px)');
await page.waitForTimeout(300);
const once = await grown();
await page.waitForTimeout(500);
expect('a story taller than its window is seen whole, once', once > diagram, true);
expect('and grows no further', await grown(), once);
await room('');
// Nor without end when it follows its window with a delay.
await reload();
await bothRan();
await drawn('who-calls-whom')
  .locator('#turbobook-root > *')
  .evaluate(
    (story: HTMLElement) => void (story.style.cssText = 'height: 100vh; transition: height 0.25s'),
  );
await page.waitForTimeout(1500);
const settled = await grown();
await page.waitForTimeout(1000);
expect('a story that follows its window slowly', await grown(), settled);
// What is in a story a moment later than the rest is not cut off.
await reload();
await bothRan();
await room('300px');
await page.waitForTimeout(300);
expect('a story that gets taller', await grown(), 300 + 32);
await room('');
// In a narrower window what is in the diagram takes more lines, and the frame gets that height: also
// a page that was opened that narrow, where a static build knows the height of a wider one.
const diagramHeights = () =>
  page
    .locator(`iframe[data-story-frame="${HOW}--who-calls-whom"]`)
    .evaluate((frame: HTMLIFrameElement) =>
      [frame.clientHeight, frame.contentDocument!.body.offsetHeight].join(),
    );
await page.setViewportSize({ width: 320, height: 800 });
await page.waitForTimeout(500);
const narrow = await diagramHeights();
expect('the height of a narrow diagram', narrow.split(',')[0], narrow.split(',')[1]);
expect('which is another one', narrow !== `${diagram},${content}`, true);
await reload();
await bothRan();
await page.waitForTimeout(300);
expect('the height of a diagram that was opened narrow', await diagramHeights(), narrow);
await page.setViewportSize({ width: 1440, height: 900 });
await page.evaluate(() => void (window.__ended = ['the same document']));
await page.getByRole('button', { name: 'Nobody' }).click();
await page.getByRole('menuitemradio', { name: 'Ada' }).click();
await bothRan();
await page.getByRole('article').getByRole('link', { name: 'Without A Title' }).click();
await page.waitForURL('**/story/notes--without-a-title*');
expect('a link keeps who is logged in', page.url().includes('Ada'), true);
expect(
  'and the document',
  await page.evaluate(() => window.__ended.includes('the same document')),
  true,
);

// Who is logged in is a menu of the toolbar. Another choice is another run: here without a redirect.
await ended(visit('profile--profile'));
expect('nobody is sent to the notes', await heading(), 'Notes');
await page.getByRole('button', { name: 'Nobody' }).click();
await ended(() => page.getByRole('menuitemradio', { name: 'Ada' }).click());
expect('Ada is not', await heading(), 'Hello, Ada');

// A story of one component, which has a preview file and so a page of its own.
expect(
  'a component, with its styles',
  await ended(visit('stories-note-text--written')),
  'stories-note-text--written played',
);
expect('a component', await shows('Bread and tulips.'), true);
expect('and no address bar', await bar.count(), 0);
await ended(visit('notes--empty'));

if (!isStatic) {
  // A diagram that is saved on a docs page has the height of what it is now.
  const docs = path.join(project, 'stories/adding-a-note.docs.tsx');
  const written = await readFile(docs, 'utf8');
  await goto(new URL(`${base}/docs/${HOW}--docs`, origin).href);
  await bothRan();
  /** Waits until the diagram is as tall as it was, or taller, and its frame with it. */
  const diagramIs = async (taller: boolean) => {
    const wanted = (heights: string) => {
      const [frame, story] = heights.split(',').map(Number);
      return frame === story && (taller ? story > diagram : story === diagram);
    };
    for (let tries = 0; tries < 100 && !wanted(await diagramHeights()); tries++)
      await page.waitForTimeout(50);
    const heights = await diagramHeights();
    expect(`a diagram that is saved (${heights}, before ${diagram})`, wanted(heights), true);
    // Vite's watcher can miss a save that comes right after another.
    await page.waitForTimeout(500);
  };
  try {
    await writeFile(docs, written.replace("padding: '8px 12px'", "padding: '48px 12px'"));
    await diagramIs(true);
  } finally {
    await writeFile(docs, written);
  }
  await diagramIs(false);
  await ended(visit('notes--empty'));

  // A file of the app that is saved: the page loads again as its story, not as the address it is at.
  const file = path.join(project, 'src/routes/index.tsx');
  const source = await readFile(file, 'utf8');
  try {
    await writeFile(file, source.replace('<h1>Notes</h1>', '<h1>Saved</h1>'));
    expect('a save', await shows('Saved'), true);
  } finally {
    await writeFile(file, source);
  }
  expect('and back', await shows('Add a note'), true);
}

await browser.close();
// WebKit can say of such a file that it may not load it, "due to access control checks".
const left = problems.filter(
  (problem) =>
    !(
      problem.endsWith('due to access control checks.') &&
      [...stopped].some((file) => problem.includes(file))
    ),
);
console.log(JSON.stringify({ problems: left, stopped: [...stopped] }, null, 2));
process.exitCode = left.length > 0 ? 1 : 0;
