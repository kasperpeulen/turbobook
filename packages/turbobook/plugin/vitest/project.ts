// The Vitest project that runs stories. Its tests are the stories themselves: a story file is a test
// file, and each test calls the story's own `run` (`host.ts`). Every run outside a tab goes through
// it: `vitest` on a command line (the plugin hands it to Vitest, `index.ts`), and the runner of the
// dev server and the static build (`runner-process.ts`).
import { existsSync } from 'node:fs';
import path from 'node:path';

/** The width a story is run at: a story frame in a docs article at full width (1000px, minus padding and border). */
export const RUN_WIDTH = 958;
export const HOST = path.join(import.meta.dirname, 'host.ts');
export const NAME = 'turbobook';

/**
 * The line Vitest's own server puts in front of a worker: a context that is not its test page. A
 * story page it serves is one too. Vitest's server rewrites every dynamic import to a call of this
 * global, which is Vitest's own and not documented: an upgrade can change it. It is here only for
 * a story that shows another story in a frame (the manager's own stories).
 */
export const NOT_A_TEST_PAGE =
  'globalThis.__vitest_browser_runner__ ??= { wrapDynamicImport: (f, specifier) => f(specifier) };';
/** How long a story may take. The first one of a whole app loads all of it, which on a small CI machine takes over ten seconds. */
export const STORY_MS = 30_000;

type Browser = 'chromium' | 'firefox' | 'webkit';

/** Not every Linux has Chrome, where Chromium is what people have. Playwright's own Chromium runs the stories there. */
const chromeIsThere = process.platform !== 'linux' || existsSync('/opt/google/chrome/chrome');

export async function browserOptions(browser: Browser = 'chromium') {
  const { playwright } = await import('@vitest/browser-playwright');
  return {
    enabled: true,
    headless: true,
    // The Chrome that is installed, as the people who read a Turbobook have it. Another browser is Playwright's own build.
    provider: playwright({
      ...(browser === 'chromium' && chromeIsThere && { launchOptions: { channel: 'chrome' } }),
      // A test asks for no motion, as a person can. What animates and honours that (the manager
      // does) is at its end at once, so what a test sees does not depend on how fast its machine
      // is: a closing menu is gone, not fading for as long as the machine takes.
      contextOptions: { reducedMotion: 'reduce' },
    }),
    instances: [{ browser }],
    viewport: { width: RUN_WIDTH, height: 800 },
    screenshotFailures: false,
  };
}

/**
 * The project as a value, for a Vitest config that lists its projects itself:
 *
 *     import { storiesProject } from 'turbobook/vitest';
 *     test: { projects: [{ extends: true, test: { name: 'unit' } }, await storiesProject()] }
 *
 * A config that does not list it is given it by the plugin. Which files are its tests is the
 * plugin's to say; `browser` says which browser runs them.
 */
export async function storiesProject({ browser }: { browser?: Browser } = {}) {
  return {
    extends: true as const,
    test: { name: NAME, testTimeout: STORY_MS, browser: await browserOptions(browser) },
  };
}
