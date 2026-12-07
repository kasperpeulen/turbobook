// Runs one story page alone and prints what it reported: how the run went, its steps, what failed.
// Usage: node tools/story-run.ts <base> <story id>     e.g. http://localhost:6700/__turbobook fixture-subscribe--subscribes
import { chromium } from 'playwright-core';

import { a11yResult, type A11yResult } from '../packages/addon-a11y/src/report.ts';
import { reports, storyPageUrl } from '../packages/turbobook/src/shared/contracts.ts';
import { valuesOf, type CoreFact, type Heard } from './heard.ts';

type Said = Heard<CoreFact | A11yResult>;
/** What this script keeps on the story page. */
declare const window: Window & typeof globalThis & { __heard: Said[] };

const [base, storyId] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const said: Record<string, string>[] = [];
page.on('pageerror', (error) => said.push({ pageerror: error.message }));
page.on(
  'console',
  (message) =>
    ['error', 'warning'].includes(message.type()) &&
    said.push({ [message.type()]: message.text() }),
);
// A page that is opened alone reports to itself. A story page in a frame of the story reports to it too: only the story's own words are kept.
await page.addInitScript((storyId) => {
  window.__heard = [];
  window.addEventListener(
    'message',
    (event: MessageEvent<Said | null>) =>
      event.source === window &&
      event.data?.turbobook === 2 &&
      event.data.storyId === storyId &&
      window.__heard.push(event.data),
  );
}, storyId);
await page.goto(
  new URL(base).origin +
    storyPageUrl(new URL(base).pathname.replace(/\/$/, ''), { storyId, args: {}, globals: {} }),
  { waitUntil: 'load' },
);
await page
  .waitForFunction(
    () =>
      window.__heard.some(
        (message) => message.value?.phase === 'played' || message.value?.phase === 'failed',
      ),
    null,
    { timeout: 15000 },
  )
  .catch(() => said.push({ timeout: 'no end of the run in 15 s' }));
// What comes after the end of the run: the accessibility check's result.
await page.waitForTimeout(600);
const heard = await page.evaluate(() => window.__heard);
for (const { phase, error } of valuesOf(heard, reports.render))
  console.log('render', phase, error?.message ?? '');
for (const step of valuesOf(heard, reports.steps)) {
  if ('name' in step)
    console.log('  step', step.id, step.name, JSON.stringify(step.args).slice(0, 120));
  else if (step.status === 'failed') console.log('  FAILED', step.id, step.error?.message);
}
for (const { status, violations } of valuesOf(heard, a11yResult)) {
  console.log(
    'a11y',
    status,
    violations.map(
      (rule) =>
        `${rule.id} (${rule.total}): ${rule.nodes.map((node) => node.target.join(' ')).join(' | ')}`,
    ),
  );
}
for (const line of said) console.log(JSON.stringify(line));
await browser.close();
