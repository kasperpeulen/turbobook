// The other side of extract.ts: the real Storybook's extract over its static build, as Chromatic
// does it: open iframe.html in a browser and ask the preview for every story.
// Usage: pnpm node tools/extract-storybook.ts <storybook-static> [out.json]
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { chromium } from 'playwright-core';
import sirv from 'sirv';

declare const window: Window &
  typeof globalThis & {
    __STORYBOOK_PREVIEW__: {
      ready(): Promise<void>;
      extract(): Promise<Record<string, { parameters: unknown }>>;
    };
  };

const started = performance.now();
const server = createServer(sirv(process.argv[2]!)).listen(0);
const { port } = server.address() as AddressInfo;
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`http://localhost:${port}/iframe.html`);
await page.waitForFunction(() => window.__STORYBOOK_PREVIEW__?.extract);
const stories = await page.evaluate(async () => {
  await window.__STORYBOOK_PREVIEW__.ready();
  const stories = await window.__STORYBOOK_PREVIEW__.extract();
  return JSON.parse(
    JSON.stringify(
      Object.entries(stories).map(([id, story]) => ({ id, parameters: story.parameters })),
    ),
  ) as { id: string; parameters: unknown }[];
});
const count = stories.length;
if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(stories, null, 2));
await browser.close();
server.close();
console.log(JSON.stringify({ stories: count, totalMs: Math.round(performance.now() - started) }));
