// Checks on docs pages written in MDX, and on the page a component gets without one.
// Usage: node tools/docs-check.ts [base] [--static]
//   base   http://localhost:6700/__turbobook for the dev server, http://localhost:6701 for a static build
//
// What it looks at: the page as the server sends it, before any script (prose, blocks and the
// height of every frame are there); that the author's own JSX is on a story page and not in the
// manager; that a block works (the code of a canvas, controls that change the story); and, against
// a dev server, that a saved MDX file shows without the page being loaded again.
// It prints JSON. `problems` should be empty.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { chromium, type Locator } from 'playwright-core';

import type { Row } from '../packages/turbobook/src/shared/tree.ts';
import { askRun } from './ask-run.ts';
import { project, projectFile } from './project.ts';

/** What this script keeps on a page: a mark that a reload would lose. The manager's own router is declared where it is set (`manager/client.tsx`). */
declare const window: Window & typeof globalThis & { __kept?: true; __forged?: true };

const args = process.argv.slice(2);
const base = (
  args.find((arg) => arg.startsWith('http')) ?? 'http://localhost:6700/__turbobook'
).replace(/\/$/, '');
const isStatic = args.includes('--static');
// What a docs page knows of its stories (how tall each is, whether a story's code can be written from
// its args) is what a run found: this asks for every story of the pages it reads, inline ones too.
await askRun(base, {
  files: [
    'src/stories/Button.stories',
    'src/stories/Header.stories',
    'src/stories/Header.mdx',
    'src/stories/Notice.stories',
  ],
});

const problems: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (!ok) problems.push(detail === undefined ? name : `${name}: ${JSON.stringify(detail)}`);
  return ok;
};

// ───────────────────────────── the page as the server sends it ─────────────────────────────

const html = async (id: string) => (await fetch(`${base}/docs/${id}${isStatic ? '/' : ''}`)).text();
const framesOf = (text: string) =>
  [...text.matchAll(/<iframe[^>]*>/g)].map(([tag]) => ({
    story: /data-story-frame="([^"]+)"/.exec(tag)?.[1],
    height: Number(/ height="(\d+)"/.exec(tag)?.[1]),
  }));

const written = await html('example-header--docs');
const first = { bytes: written.length, frames: framesOf(written) };
check(
  'the first HTML of a written page has its prose',
  written.includes('One story, three ways</h2>') &&
    written.includes('Your own JSX is not a block.'),
);
check(
  'the first HTML has what its blocks show: the title, the description, the controls, the code',
  [
    '<h1>Header</h1>',
    'The bar at the top of every page of the app',
    'The bar at the top of a page',
    'data-testid="docs-controls"',
    'onCreateAccount',
    'data-testid="source"',
    'Every story</h2>',
  ].every((text) => written.includes(text)),
  first,
);
check(
  'every frame of the page is in the first HTML with the height its story has',
  first.frames.length === 6 && first.frames.every((frame) => frame.height > 0),
  first.frames,
);
check(
  'the author’s own JSX is one frame of the page: an inline story',
  first.frames.filter((frame) => frame.story === 'example-header--docs-inline-1').length === 1,
  first.frames,
);
check(
  'nothing of the author’s own JSX is in the manager’s HTML',
  !written.includes('Ada Lovelace') && !written.includes('like this one'),
);

const introduction = await html('introduction--docs');
check(
  'HTML that is written out is prose, in the first HTML, and no frame',
  introduction.includes('<kbd>K</kbd>'),
);
const contents = /<aside class="turbobook-toc"[\s\S]*?<\/aside>/.exec(introduction)?.[0] ?? '';
check(
  'a heading has an id and an anchor, in the first HTML',
  introduction.includes('<h2 id="docs-components-of-your-own"><a class="turbobook-anchor"'),
);
check(
  'the page has a table of contents of its headings, in the first HTML',
  ['#your-own-components', '#docs-components-of-your-own', '#what-it-supports'].every((href) =>
    contents.includes(`href="${href}"`),
  ),
  contents.slice(0, 300),
);
check('code is coloured by the server', introduction.includes('<pre class="shiki'));
check(
  'Markdown a <Markdown> block holds is prose',
  introduction.includes('And Markdown that is a string'),
);
// The project's own docs component: drawn by the manager in its first HTML, with a story inside it in its frame.
const callout =
  /<aside class="callout" data-tone="tip"[\s\S]*?<\/aside>/.exec(introduction)?.[0] ?? '';
check(
  'a docs component of the project is drawn by the manager, in the first HTML, with what it holds',
  callout.includes('Where it runs') &&
    /data-story-frame="example-button--secondary"[^>]* height="\d+"/.test(callout),
  callout.slice(0, 300),
);

const generated = await html('example-button--docs');
check(
  'a generated page is made of the same blocks: title, description, the first story, controls, the other stories',
  [
    '<h1>Button</h1>',
    'Primary UI component for user interaction',
    'data-testid="docs-controls"',
    '<h2 id="stories">',
    '<h3 id="anchor--example-button--secondary">',
    'aria-label="Zoom in"',
  ].every((text) => generated.includes(text)),
);

const rows = (await (await fetch(`${base}/api/sidebar.json`)).json()) as Row[];
// An inline story is the `n`th piece of JSX of a page: `inlineStoryId`. A story called "Inline Radio" is not one.
const inlineRows = rows.filter(([id]) => /--docs-inline-\d+$/.test(id));
check('an inline story is not in the sidebar', inlineRows.length === 0, inlineRows);
check(
  'the written page is the one docs page of its component',
  rows.filter(([id]) => id === 'example-header--docs').length === 1,
);

// ───────────────────────────── in a browser ─────────────────────────────

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors: string[] = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.goto(`${base}/docs/example-header--docs`, { waitUntil: 'load' });
const docs = page.getByTestId('docs');
const inline = page.frameLocator('iframe[data-story-frame="example-header--docs-inline-1"]');

await page
  .locator('iframe[data-story-frame="example-header--docs-inline-1"]')
  .scrollIntoViewIfNeeded();
await inline.locator('.storybook-header').first().waitFor();
const piece = await inline.locator('body').evaluate((body: HTMLElement) => ({
  headers: body.querySelectorAll('.storybook-header').length,
  // What Markdown made of the sentence around the author's JSX, styled as the docs text is.
  paragraph: getComputedStyle(body.querySelector('p.turbobook-md')!).fontSize,
  // The app's own stylesheet is in the frame: a story page's, not the manager's.
  button: getComputedStyle(body.querySelector('.storybook-button')!).borderRadius,
  layout: body.className,
}));
check(
  'the author’s JSX runs on a story page, with what the file imports and exports',
  piece.headers === 2,
  piece,
);
check(
  'Markdown around the author’s JSX reads as the docs text, and the app’s styles are the app’s',
  piece.paragraph === '14px' && piece.button !== '0px',
  piece,
);
check(
  'the manager’s own document holds none of the author’s components',
  (await page.locator('.storybook-header, .storybook-button').count()) === 0,
);
const pieceHeight = await page
  .locator('iframe[data-story-frame="example-header--docs-inline-1"]')
  .evaluate((frame: HTMLIFrameElement) => ({
    given: Number(frame.height),
    needed: frame.contentDocument!.documentElement.scrollHeight,
  }));
check(
  'the frame of the author’s JSX is as tall as what is in it',
  pieceHeight.given === pieceHeight.needed,
  pieceHeight,
);
// A frame takes the height its story reports, so only the first HTML says whether the server knew it: with that height nothing moves.
const sent = first.frames.find((frame) => frame.story === 'example-header--docs-inline-1')?.height;
check('and the server’s HTML already had it at that height', sent === pieceHeight.needed, {
  sent,
  ...pieceHeight,
});

// Under a story stands how it is drawn, always: there is nothing to press to see it.
const canvas = docs
  .locator('[data-testid=docs-story][data-story="example-header--logged-in"]')
  .first();
check(
  'a canvas has its code under it, the JSX of its story',
  ((await canvas.getByTestId('source').textContent()) ?? '').includes("name: 'Jane Doe'"),
  await canvas.getByTestId('source').textContent(),
);
check(
  'and no button shows or hides it',
  (await docs.getByRole('button', { name: /(Show|Hide) code/ }).count()) === 0,
);
// The controls of a page change the story they are of, wherever the page shows it.
await page.goto(`${base}/docs/example-button--docs`, { waitUntil: 'load' });
const primary = page
  .locator('iframe[data-story-frame="example-button--primary"]')
  .first()
  .contentFrame();
await primary.locator('button').waitFor();
await page.getByTestId('docs-controls').locator('[data-arg=label] textarea').fill('Changed here');
await primary
  .getByRole('button', { name: 'Changed here' })
  .waitFor({ timeout: 5000 })
  .then(
    () => {},
    () => check('the controls of a docs page change its story', false),
  );
// The code next to a story is how it is drawn, as one expression: its JSX, with its args in it.
// The server writes it from the story's file, and no run is asked for it. It can be edited, and
// the story follows.
const primaryCanvas = docs
  .locator('[data-testid=docs-story][data-story="example-button--primary"]')
  .first();
const editor = primaryCanvas.getByRole('textbox', { name: /^Code of/ });
await editor.waitFor({ timeout: 10000 });
const snippet = ((await editor.textContent()) ?? '').trim();
check(
  'the code under a story is its JSX, and nothing else of the story',
  snippet.startsWith('<Button') && snippet.includes('primary') && !snippet.includes('meta.story'),
  snippet,
);
await editor.click();
await page.keyboard.press('ControlOrMeta+a');
await page.keyboard.insertText('<Button label="Typed here" />');
await primary
  .getByRole('button', { name: 'Typed here' })
  .waitFor({ timeout: 5000 })
  .then(
    () => {},
    () => check('a story follows its code as it is edited on a docs page', false),
  );
// Code that does not compile is said next to the code, and the story stays as it was.
await page.keyboard.insertText(' <');
await primaryCanvas
  .getByRole('alert')
  .waitFor({ timeout: 5000 })
  .then(
    () => {},
    () => check('code that does not compile is said next to the code', false),
  );
check(
  'and the story stays as it was',
  (await primary.getByRole('button', { name: 'Typed here' }).count()) === 1 &&
    !(await primary.locator('#turbobook-error').isVisible()),
);
await primaryCanvas.getByRole('button', { name: 'Reset code' }).click();
await primary
  .getByRole('button', { name: 'Changed here' })
  .waitFor({ timeout: 5000 })
  .then(
    () => {},
    () => check('Reset shows the story as its file has it, with the args of the session', false),
  );
// Code runs for the manager's own frame and for nothing else. A link someone made up runs nothing:
// opened in a tab of its own, or put into the manager's frame from outside it, as a page that
// frames the manager can do.
// The frame's own address with code added, so the frame keeps what the checks below look at.
const forged = await primaryCanvas.locator('iframe').evaluate((frame) => {
  const url = new URL((frame as HTMLIFrameElement).contentWindow!.location.href);
  url.searchParams.set('code', 'globalThis.__forged = true; exports.default = () => null;');
  return url.href;
});
const ran = (body: Locator) => body.evaluate(() => window.__forged ?? false);
const tab = await browser.newPage();
await tab.goto(forged, { waitUntil: 'load' });
await tab.locator('#turbobook-root button').waitFor();
check('code in a link runs nothing in a tab of its own', !(await ran(tab.locator('body'))));
await tab.close();
await primaryCanvas
  .locator('iframe')
  .evaluate(
    (frame, url) => (frame as HTMLIFrameElement).contentWindow!.location.replace(url),
    forged,
  );
await page.waitForTimeout(1000);
await primary.locator('button').first().waitFor();
check(
  'and nothing when it is put into the frame of the manager',
  !(await ran(primary.locator('body'))),
);
// Zoom and reload, and the frame stays as tall: nothing under it moves.
const tall = () => primaryCanvas.evaluate((element) => element.getBoundingClientRect().height);
const drawnAt = () =>
  primaryCanvas.locator('iframe').evaluate((frame) => getComputedStyle(frame).transform);
const before = await tall();
await primaryCanvas.getByRole('button', { name: 'Zoom in' }).click();
const zoomedIn = { before, after: await tall(), transform: await drawnAt() };
await primaryCanvas.getByRole('button', { name: 'Zoom out' }).click();
await primaryCanvas.getByRole('button', { name: 'Zoom out' }).click();
const zoomedOut = { after: await tall(), transform: await drawnAt() };
// `matrix(1.25, …)`: the story drawn larger. `matrix(0.8, …)`: smaller.
check(
  'a story block zooms in and out',
  zoomedIn.transform.startsWith('matrix(1.25') && zoomedOut.transform.startsWith('matrix(0.8'),
  { zoomedIn, zoomedOut },
);
check(
  'and its frame stays as tall as it was',
  zoomedIn.after === before && zoomedOut.after === before,
  { zoomedIn, zoomedOut },
);
await primaryCanvas.getByRole('button', { name: 'Reset zoom' }).click();
// The story's own page, from the toolbar: as the story runs, with its args, and not as a docs page shows it.
const alone = await primaryCanvas
  .getByRole('link', { name: 'Open canvas in new tab' })
  .getAttribute('href');
check(
  'the link to the story’s own page is to the story as it runs',
  alone !== null && !alone.includes('shownOnly') && alone.includes('Changed'),
  alone,
);
// The story is drawn anew: what is on its page now is gone after the reload, and the args stay.
await primary
  .getByRole('button', { name: 'Changed here' })
  .evaluate((button) => button.setAttribute('data-before-reload', ''));
await primaryCanvas.getByRole('button', { name: 'Reload story' }).click();
await primary
  .locator('button[data-before-reload]')
  .waitFor({ state: 'detached', timeout: 5000 })
  .then(
    () => {},
    () => check('a story block reloads its story', false),
  );
await primary
  .getByRole('button', { name: 'Changed here' })
  .waitFor({ timeout: 5000 })
  .then(
    () => {},
    () => check('and its story keeps the args it has', false),
  );

// What was typed is the tab's, and not that one place's: the story's own page draws it too, and
// says the same in its first panel, above the controls. Put back there, it is put back on the docs
// page as well.
await editor.click();
await page.keyboard.press('ControlOrMeta+a');
await page.keyboard.insertText('<Button label="Typed here" />');
await primary.getByRole('button', { name: 'Typed here' }).waitFor({ timeout: 5000 });
await page.getByTestId('sidebar').locator('a[href*="/story/example-button--primary"]').click();
const own = page.frameLocator('[data-testid=canvas] iframe[data-story-frame]');
await own
  .getByRole('button', { name: 'Typed here' })
  .waitFor({ timeout: 5000 })
  .then(
    () => {},
    () => check('a story edited on a docs page is drawn that way on its own page', false),
  );
const panel = page.getByTestId('panel');
const panelEditor = panel.getByRole('textbox', { name: /^Code of/ });
await panelEditor.waitFor({ timeout: 10000 });
check(
  'and its first panel has the code as it was typed, above the controls',
  ((await panelEditor.textContent()) ?? '').trim() === '<Button label="Typed here" />' &&
    (await panel.evaluate(
      (element) =>
        (element
          .querySelector('[data-testid=story-code]')!
          .compareDocumentPosition(element.querySelector('[data-testid=controls]')!) &
          Node.DOCUMENT_POSITION_FOLLOWING) !==
        0,
    )),
  await panelEditor.textContent(),
);
await panel.getByRole('button', { name: 'Reset controls' }).click();
await own
  .getByRole('button', { name: 'Button', exact: true })
  .waitFor({ timeout: 5000 })
  .then(
    () => {},
    () => check('Reset in the panel shows the story as its file has it, code and args', false),
  );
await page.goBack();
await editor.waitFor({ timeout: 10000 });
check(
  'and the docs page has it back too',
  ((await editor.textContent()) ?? '').trim() === snippet,
  await editor.textContent(),
);

// A docs page is for reading: a story on it is shown, and its test does not run.
const asked: string[] = [];
page.on('request', (request) => asked.push(request.url()));
await page.goto(`${base}/docs/fixture-notice--docs`, { waitUntil: 'load' });
const playing = page.frameLocator('iframe[data-story-frame="fixture-notice--hard-to-read"]');
await playing.getByRole('button', { name: 'Details' }).waitFor();
// Long enough for a play function to have opened the details, as it does on the story's own page.
await page.waitForTimeout(1000);
const shownOnly = {
  opened: await playing.getByRole('button', { name: 'Details' }).getAttribute('aria-expanded'),
  scrolled: await docs.evaluate((element) => element.scrollTop),
  testFiles: asked
    .filter((url) => /axe|\/play[-.]|expect/.test(url))
    .map((url) => new URL(url).pathname),
};
check('a story on a docs page is shown and not played', shownOnly.opened === 'false', shownOnly);
check('so no play function moves the page', shownOnly.scrolled === 0, shownOnly);
check(
  'and nothing a test or an addon’s check needs is loaded',
  shownOnly.testFiles.length === 0,
  shownOnly,
);
check('nothing threw in the manager', errors.length === 0, errors);

// ───────────────────────────── a save, in dev ─────────────────────────────

let said: string | null | undefined;
if (!isStatic) {
  const file = path.join(project, projectFile('src/stories/Header.mdx'));
  const source = readFileSync(file, 'utf8');
  await page.goto(`${base}/docs/example-header--docs`, { waitUntil: 'load' });
  // Both documents are marked: one that is loaded again has lost its mark.
  await page.evaluate(() => void (window.__kept = true));
  await page
    .locator('iframe[data-story-frame="example-header--docs-inline-1"]')
    .scrollIntoViewIfNeeded();
  await inline.locator('.storybook-header').first().waitFor();
  await inline.locator('body').evaluate(() => void (window.__kept = true));
  const kept = async () => ({
    manager: await page.evaluate(() => window.__kept === true),
    frame: await inline.locator('body').evaluate(() => window.__kept === true),
  });
  try {
    writeFileSync(file, source.replace('## One story, three ways', '## One story, saved'));
    await docs.getByRole('heading', { name: 'One story, saved' }).waitFor({ timeout: 5000 });
    check(
      'a saved change to the prose shows, and nothing is loaded again',
      (await kept()).manager && (await kept()).frame,
      await kept(),
    );

    writeFileSync(
      file,
      source.replace(
        "['Ada Lovelace', 'Grace Hopper']",
        "['Ada Lovelace', 'Grace Hopper', 'Margaret Hamilton']",
      ),
    );
    await inline.getByText('Margaret Hamilton').waitFor({ timeout: 5000 });
    check(
      'a saved change to the author’s JSX shows in its frame, and nothing is loaded again',
      (await kept()).manager && (await kept()).frame,
      await kept(),
    );

    writeFileSync(
      file,
      source.replace(
        '<Stories title="Every story" />',
        '<Stories title="Every story" />\n\nAnd one more piece:\n\n<Button label="Added" />',
      ),
    );
    await page
      .frameLocator('iframe[data-story-frame="example-header--docs-inline-2"]')
      .getByRole('button', { name: 'Added' })
      .waitFor({ timeout: 5000 });
    check('a new piece of JSX is a new frame of the page', (await kept()).manager, await kept());

    // The page shows a story as it is written: a save of the story's own file reaches the page.
    const storyFile = path.join(project, projectFile('src/stories/Header.stories'));
    const stories = readFileSync(storyFile, 'utf8');
    writeFileSync(file, source);
    try {
      writeFileSync(storyFile, stories.replace("name: 'Jane Doe'", "name: 'Katherine Johnson'"));
      await docs
        .getByTestId('source')
        .filter({ hasText: 'Katherine Johnson' })
        .first()
        .waitFor({ timeout: 5000 });
    } catch (error) {
      check('a saved change to a story shows in its code on the page', false, String(error));
    } finally {
      writeFileSync(storyFile, stories);
    }

    writeFileSync(
      file,
      source.replace(
        '<Story of={HeaderStories.LoggedIn} />',
        '<div>\n  <Story of={HeaderStories.LoggedIn} />\n</div>',
      ),
    );
    const alert = docs.getByRole('alert');
    await alert.waitFor({ timeout: 5000 });
    said = await alert.textContent();
    check(
      'a block inside the author’s JSX is said on the page, where it stands',
      /<Story> on line \d+ is inside something else/.test(said ?? ''),
      said,
    );
  } catch (error) {
    check('a save in dev', false, String(error));
  } finally {
    writeFileSync(file, source);
  }
  await docs.getByRole('heading', { name: 'One story, three ways' }).waitFor({ timeout: 5000 });
}

await browser.close();
console.log(
  JSON.stringify(
    {
      base,
      written: first,
      inline: piece,
      inlineHeight: pieceHeight,
      shownOnly,
      problem: said,
      problems,
    },
    null,
    2,
  ),
);
process.exit(problems.length > 0 ? 1 : 0);
