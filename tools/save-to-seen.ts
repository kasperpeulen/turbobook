// How long from saving an addon's source file until the open manager shows the change.
// Usage: node tools/save-to-seen.ts [origin] [runs]   against the dev server.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { chromium } from 'playwright-core';

const origin = process.argv[2] ?? 'http://localhost:6700/__turbobook';
const runs = Number(process.argv[3] ?? 5);
const file = path.join(import.meta.dirname, '../packages/turbobook/src/addons/actions/panel.tsx');
const original = readFileSync(file, 'utf8');
const marker = 'This story reports calls to';
if (!original.includes(marker)) throw new Error(`"${marker}" is no longer in ${file}.`);

const browser = await chromium.launch({ channel: 'chrome' });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const problems: string[] = [];
page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
await page.goto(`${origin}/story/example-button--primary?panel=actions`);
await page.getByTestId('actions').getByText(marker).waitFor();

const times: number[] = [];
try {
  for (let run = 0; run < runs; run++) {
    const edited = `${marker} (edit ${run})`;
    const started = performance.now();
    writeFileSync(file, original.replace(marker, edited));
    await page.getByTestId('actions').getByText(edited).waitFor();
    times.push(Math.round(performance.now() - started));
  }
} finally {
  writeFileSync(file, original);
}
await page.getByTestId('actions').getByText('(edit').waitFor({ state: 'detached' });
times.sort((a, b) => a - b);
console.log(
  JSON.stringify({
    saveToSeenMs: {
      median: times[Math.floor(times.length / 2)],
      min: times[0],
      max: times.at(-1),
      runs: times,
    },
    problems,
  }),
);
await browser.close();
