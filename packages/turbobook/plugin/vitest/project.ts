// The Vitest project that runs stories: a browser project whose tests are hosts of story pages.
// Three callers use it: `vitest` on a command line (the plugin injects it, `index.ts`), the dev
// server and the static build (both through `runner-process.ts`).
import path from 'node:path';

import type { Told } from './host.ts';

/** The width a story is run at: a story frame in a docs article at full width (1000px, minus padding and border). */
export const RUN_WIDTH = 958;
export const HOST = path.join(import.meta.dirname, 'host.ts');
export const NAME = 'turbobook';

/** The line Vitest's own server puts in front of a worker: a context that is not its test page. A story page it serves is one too. */
export const NOT_A_TEST_PAGE = 'globalThis.__vitest_browser_runner__ ??= { wrapDynamicImport: (f, specifier) => f(specifier) };';

export async function browserOptions(browser = 'chromium') {
  const { playwright } = await import('@vitest/browser-playwright');
  return {
    enabled: true,
    headless: true,
    // The Chrome that is installed, as the manager's users have it. Another browser is Playwright's own build.
    provider: playwright(browser === 'chromium' ? { launchOptions: { channel: process.env.TURBOBOOK_CHANNEL ?? 'chrome' } } : {}),
    instances: [{ browser: browser as 'chromium' | 'firefox' | 'webkit' }],
    viewport: { width: RUN_WIDTH, height: 800 },
    screenshotFailures: false,
  };
}

export const told = (settings: Partial<Told> & Pick<Told, 'base'>): Told => ({ origin: '', inPlace: true, width: RUN_WIDTH, ...settings });

/**
 * The project as a value, for a Vitest config that lists its projects itself:
 * `projects: [{ extends: true, test: { name: 'unit' } }, await storiesProject()]`.
 * Which files are its tests is the plugin's to say (`index.ts`); `browser` here says which browsers.
 */
export async function storiesProject({ browser = process.env.TURBOBOOK_BROWSER }: { browser?: string } = {}) {
  return { extends: true as const, test: { name: NAME, browser: await browserOptions(browser) } };
}
