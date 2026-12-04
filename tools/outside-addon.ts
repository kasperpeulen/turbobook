// The addon in `outside-addon/` is a folder with no package.json, no dependencies and no build.
// This checks that it works as plain imports of `react` and `turbobook/*`, styles included: its
// manager entry, its endpoints in Node, and its preview entry, whose report the panel shows.
// Usage: pnpm node tools/outside-addon.ts [origin] [--static]   against the dev server or the static build.
import { chromium, type Page } from 'playwright-core';

import { askRun } from './ask-run.ts';
import type { Notes } from './heard.ts';
import { projectFile } from './project.ts';

const origin = process.argv[2] ?? 'http://localhost:6700/__turbobook';
<<<<<<< HEAD
const url = `${origin}/story/example-button--primary/file`;
// What the panel shows of the story (how many elements it has) is what a run of it reported.
await askRun(origin, { storyIds: ['example-button--primary'] });
=======
const isStatic = process.argv.includes('--static');
const url = `${origin}/story/example-button--primary?panel=file`;
>>>>>>> origin/main
const browser = await chromium.launch({ channel: 'chrome' });
const out: Notes = {};
const problems: string[] = [];
const expect = (name: string, actual: unknown, expected: unknown) =>
  actual !== expected &&
  problems.push(`${name}: ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);

/** What the panel looks like: read from the page the server sent, so this is the first paint. */
const styles = (page: Page) =>
  page.getByTestId('file').evaluate((panel: HTMLElement) => {
    const style = (selector: string) => getComputedStyle(panel.querySelector(selector)!);
    return {
      columns: style('dl').gridTemplateColumns.split(' ').length,
      valueBorder: style('dd').borderLeftWidth,
      buttonSpacing: style('button').letterSpacing,
      text: panel.innerText.replace(/\s+/g, ' '),
    };
  });

// 1. The first paint: the server rendered the panel, and the one stylesheet holds its styles. Read
// with JavaScript disabled, except on a static build: a file server cannot read `?panel=`, so a
// static page opens this panel when it has come to life, and its styles are read then.
for (const [name, width] of [
  ['wide', 1440],
  ['narrow', 700],
] as const) {
  const context = await browser.newContext({
    javaScriptEnabled: isStatic,
    viewport: { width, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(url);
  out[name] = await styles(page);
  await context.close();
}
// `Elements 2`: what the addon's preview entry reported in the server's run of the story, read by its endpoint.
expect(
  'text',
  out.wide.text,
  `Story file /${projectFile('src/stories/Button.stories')} Export Primary Component Button Elements 2 Copy path`,
);
// Tailwind classes, two of which nothing else in the manager uses: compiled when the manager is linked.
expect('grid columns', out.wide.columns, 2);
expect(
  'letter spacing of the button (tracking-wide)',
  out.wide.buttonSpacing !== 'normal' && out.wide.buttonSpacing !== '0px',
  true,
);
// The addon's own CSS file.
expect('border of a value (panel.css)', out.wide.valueBorder, '2px');
// Both kinds of style follow a media query.
expect('grid columns when narrow (max-md:)', out.narrow.columns, 1);
expect('border of a value when narrow (panel.css)', out.narrow.valueBorder, '0px');

// 2. JavaScript enabled: it hydrates, and its state hook works, which it would not with a second React.
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
page.on(
  'console',
  (message) => message.type() === 'error' && problems.push(`console: ${message.text()}`),
);
await page.goto(url);
await page.waitForFunction(() => window.__turbobookHydrated);
await page.getByRole('button', { name: 'Copy path' }).click();
await page.getByRole('button', { name: 'Copied' }).waitFor();
out.hydrationErrors = await page.evaluate(() => window.__turbobookRecoverable);
expect('hydration errors', out.hydrationErrors.length, 0);
// It came through the page's link like every other panel: a tab, reachable without a reload.
await page.getByRole('link', { name: 'Controls' }).click();
await page.getByTestId('controls').waitFor();
await page.getByRole('link', { name: 'File' }).click();
await page.getByTestId('file').waitFor();

console.log(JSON.stringify({ ...out, problems }, null, 2));
await browser.close();
process.exitCode = problems.length ? 1 : 0;
