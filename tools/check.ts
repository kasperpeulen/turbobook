import { chromium } from 'playwright-core';

import type { Row } from '../packages/turbobook/src/shared/tree.ts';

const browser = await chromium.launch({ channel: 'chrome' });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
page.on('response', (r) => r.status() >= 400 && console.log(r.status(), r.url()));
page.on('console', (m) => console.log(m.type(), m.text().slice(0, 300)));
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto(process.argv[2], { waitUntil: 'networkidle' });
console.log('recoverable', await page.evaluate(() => window.__turbobookRecoverable));
console.log(
  'rows',
  await page.evaluate(() => window.__turbobookQueries.getQueryData<Row[]>(['sidebar'])?.length),
);
await browser.close();
