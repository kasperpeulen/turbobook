// Stories that are pages of a whole app (`@turbobook/tanstack-cloudflare`), on the dev server's own
// story pages: the example app's own tests see them in Vitest's page only.
// Usage: PROJECT=examples/tanstack-cloudflare PORT=6730 pnpm node tools/dev.ts
//        PROJECT=examples/tanstack-cloudflare pnpm node tools/app-check.ts [origin]
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { chromium } from 'playwright-core';

import {
  managerHref,
  reports,
  type RenderFact,
} from '../packages/turbobook/src/shared/contracts.ts';
import type { Heard } from './heard.ts';
import { project } from './project.ts';

declare const window: Window & typeof globalThis & { __ended: string[] };

const origin = process.argv[2] ?? 'http://localhost:6730/__turbobook';
const { pathname: base } = new URL(origin);
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const problems: string[] = [];
const expect = (name: string, actual: unknown, expected: unknown) =>
  actual !== expected &&
  problems.push(`${name}: ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
const uncaught = (error: Error) => problems.push(`an error nobody caught: ${error.message}`);
page.on('pageerror', uncaught);

// How every run ended, as the manager hears it.
await page.addInitScript((kind) => {
  window.__ended = [];
  window.addEventListener('message', ({ data }: MessageEvent<Heard>) => {
    const { phase } = (data?.kind === kind ? data.value : {}) as Partial<RenderFact>;
    if (phase === 'played' || phase === 'failed') window.__ended.push(`${data.storyId} ${phase}`);
  });
}, reports.render.kind);
const app = page.frameLocator('iframe');
const ended = async (act: () => Promise<unknown>) => {
  await page.evaluate(() => void (window.__ended = []));
  await act();
  await page.waitForFunction(() => window.__ended?.length > 0, undefined, { timeout: 10_000 });
  return page.evaluate(() => window.__ended.at(-1));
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

// A page of the app, with the database it was given, and the play function that used it.
const visit = (storyId: string) => () =>
  page.goto(
    new URL(managerHref(base, { kind: 'story', storyId, args: {}, globals: {} }), origin).href,
  );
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

// A background that was chosen before is painted on the app's own body, also on its next page.
const background = () =>
  app.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor);
await ended(() =>
  page.goto(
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

// A docs page has several apps at once, each with a database of its own.
await page.goto(new URL(`${base}/docs/map--docs`, origin).href);
const pages = {
  'notes--one-note': 'Groceries',
  'notes--empty': 'Notes',
  'profile--profile': 'Notes',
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

// Who is logged in is a menu of the toolbar. Another choice is another run: here without a redirect.
await ended(visit('profile--profile'));
expect('nobody is sent to the notes', await heading(), 'Notes');
await page.getByRole('button', { name: 'Nobody' }).click();
await ended(() => page.getByRole('menuitemradio', { name: 'Ada' }).click());
expect('Ada is not', await heading(), 'Hello, Ada');

// A story of one component, which has a preview file and so a page of its own.
await ended(visit('stories-note-text--written'));
expect('a component', await shows('Bread and tulips.'), true);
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

await browser.close();
console.log(JSON.stringify({ problems }, null, 2));
process.exitCode = problems.length > 0 ? 1 : 0;
