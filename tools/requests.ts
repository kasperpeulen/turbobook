// Usage: node tools/requests.ts <url>   Lists every request of a page load with its status and frame.
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const origin = new URL(process.argv[2]).origin;
page.on('requestfinished', async (r) => {
  const response = await r.response();
  console.log(
    response?.status(),
    r.frame() === page.mainFrame() ? 'manager' : 'preview',
    r
      .url()
      .replace(origin, '')
      .replace(/\/Users\/[^?]*\/turbobook/, '~')
      .slice(0, 150),
  );
});
page.on('requestfailed', (r) => console.log('FAILED', r.url()));
await page.goto(process.argv[2], { waitUntil: 'networkidle' });
await browser.close();
