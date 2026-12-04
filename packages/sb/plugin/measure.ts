// The static build has no browser of its own, but the height of a story only exists in one.
// So the build opens every story page in the system's Chrome, once, and writes down how tall it is.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { DOCS_FRAME_WIDTH } from './heights.ts';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

/** Returns the height of each story, or `null` when no browser could be started. */
export async function measureHeights(outDir: string, basename: string, storyIds: string[], concurrency = 8): Promise<Record<string, number> | null> {
  let browser;
  try {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ channel: 'chrome' });
  } catch {
    return null;
  }
  try {
    const context = await browser.newContext({ viewport: { width: DOCS_FRAME_WIDTH, height: 800 } });
    // No server and no port: the files of the build are handed to the browser directly.
    const origin = 'http://storybook.invalid';
    await context.route(`${origin}/**`, async (route) => {
      const pathname = decodeURIComponent(new URL(route.request().url()).pathname).slice(basename.length);
      const file = path.join(outDir, path.extname(pathname) ? pathname : path.join(pathname, 'index.html'));
      try {
        await route.fulfill({ body: await readFile(file), contentType: TYPES[path.extname(file)] ?? 'application/octet-stream' });
      } catch {
        await route.fulfill({ status: 404, body: 'Not found' });
      }
    });
    const heights: Record<string, number> = {};
    const queue = [...storyIds];
    await Promise.all(
      Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
        const page = await context.newPage();
        for (let id = queue.pop(); id; id = queue.pop()) {
          await page.goto(`${origin}${basename}/preview/${id}`);
          // The story page writes its height on its root element (see `page.ts`).
          const height = await page.waitForFunction(() => document.documentElement.dataset.height, undefined, { timeout: 10_000 }).then((handle) => handle.jsonValue(), () => undefined);
          if (height) heights[id] = Number(height);
        }
        await page.close();
      }),
    );
    return heights;
  } finally {
    await browser.close();
  }
}
