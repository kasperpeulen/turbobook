// Usage: node tools/shot.ts <url> <out.png> [--dark] [--nojs] [--width 1440] [--height 900] [--wait ms] [--full]
import { chromium } from 'playwright-core';

const [url, out, ...flags] = process.argv.slice(2);
const flag = (name: string) => flags.includes(`--${name}`);
const opt = (name: string, fallback: number) =>
  flags.includes(`--${name}`) ? flags[flags.indexOf(`--${name}`) + 1] : fallback;
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({
  viewport: { width: Number(opt('width', 1440)), height: Number(opt('height', 900)) },
  colorScheme: flag('dark') ? 'dark' : 'light',
  javaScriptEnabled: !flag('nojs'),
  deviceScaleFactor: 1,
});
const page = await context.newPage();
page.on('pageerror', (e) => console.log('pageerror:', e.message));
page.on(
  'console',
  (m) => ['error', 'warning'].includes(m.type()) && console.log(`${m.type()}:`, m.text()),
);
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(Number(opt('wait', 1500)));
await page.screenshot({ path: out, fullPage: flag('full') });
await browser.close();
console.log('wrote', out);
