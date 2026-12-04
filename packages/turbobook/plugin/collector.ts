// The collector: a browser of the server's own that runs stories and hands back what they report.
// A story's real values (its composed args, its height, what the preview file declares) exist only
// once it has run in a browser. The static build always had a browser for this; in dev the same one
// stays open, so the server knows those values before a page asks for them.
//
// It is a host of the story page like the manager is, only not in a frame: it opens the page as a
// tab and hears the messages the page posts to its parent, which is then the page itself.
// It uses the Chrome that is installed. Without one, a run answers `null` and the server has no reports.
// With nothing to run its pages close after a second and the browser itself after a minute; the
// next run starts what it needs again.
import { setTimeout as delay } from 'node:timers/promises';

import type { BrowserContext, Page } from 'playwright-core';

import {
  isUp,
  type Json,
  type RenderFact,
  type ReportScope,
  type StoryId,
} from '../src/shared/contracts.ts';

/** The width a story is run at: a story frame in a docs article at full width (1000px, minus padding and border). */
export const REPORT_WIDTH = 958;
/** A page that has loaded and says nothing for this long will not say anything. */
const SILENCE_MS = 2_000;
/** Pages that have had nothing to run for this long are closed. */
const REST_MS = 1_000;
/** A browser that has had nothing to run for this long is closed. */
const IDLE_MS = 60_000;
/** A page runs this many stories. One that has loaded hundreds of documents holds several times the memory of a new one. */
const PAGE_RUNS = 50;

export type Fact = { kind: string; scope: ReportScope; value: Json };

type Options = {
  /** The URL of a story's page, as this browser asks for it. */
  url: (storyId: StoryId) => string;
  /** A static build has no server: it answers this browser's requests itself, from its files. */
  serve?: {
    origin: string;
    file: (pathname: string) => Promise<{ body: Buffer; contentType: string } | undefined>;
  };
  /** How many stories run at the same time. */
  concurrency?: number;
  /** How long a story gets to finish, in milliseconds. */
  patience?: number;
  /** Called once, when no browser could be started. */
  onUnavailable?: (reason: string) => void;
};

/**
 * Runs in the story page before anything else. Framed, a story page posts to its host; opened as a
 * tab, `window.parent` is the page itself, so this hears the same messages the manager would.
 *
 * A run ends with `core/render` `played` or `failed`. What play did, and what is still loading then
 * (an image, a font), can change the height once more. So the end is passed on when the page has
 * loaded and has had a frame to measure itself again. That last word travels as a message too:
 * messages arrive in the order they were posted, so it comes after whatever the page said in that frame.
 */
const LISTEN = `
if (window.top === window) {
  addEventListener('message', async (event) => {
    const data = event.data;
    if (!data) return;
    if (data.turbobookSettled) return window.__turbobookUp(data);
    if (data.turbobook !== 2) return;
    window.__turbobookUp(data);
    if (data.type !== 'report' || data.kind !== 'core/render' || (data.value.phase !== 'played' && data.value.phase !== 'failed')) return;
    if (document.readyState !== 'complete') await new Promise((resolve) => addEventListener('load', resolve, { once: true }));
    await document.fonts.ready;
    requestAnimationFrame(() => setTimeout(() => postMessage({ turbobookSettled: data.storyId }, '*')));
  });
}`;

const firstLine = (error: unknown) => String((error as Error)?.message ?? error).split('\n')[0];

export type Collector = ReturnType<typeof createCollector>;

export function createCollector({
  url,
  serve,
  concurrency = 4,
  patience = 10_000,
  onUnavailable,
}: Options) {
  let context: Promise<BrowserContext | null> | undefined;
  /** Where the messages of each open page go. */
  const inbox = new Map<Page, (message: unknown) => void>();
  const idle: Page[] = [];
  /** Stories waiting for a run, first in line first. `jobs` also holds the ones running. */
  const queue: StoryId[] = [];
  const jobs = new Map<
    StoryId,
    { done: Promise<Fact[] | null>; resolve: (facts: Fact[] | null) => void }
  >();
  const runs = new WeakMap<Page, number>();
  let running = 0;
  let closed = false;
  let unavailable = false;
  let idling: NodeJS.Timeout | undefined;
  /** Resolved once a browser that was started has run a story: its first run is slower than every later one, nothing is loaded or compiled yet. */
  let warm = Promise.withResolvers<void>();

  /** The browser is gone: whoever waits for it to be warm waits no longer, and the next one starts cold. */
  const cool = () => {
    warm.resolve();
    warm = Promise.withResolvers<void>();
  };

  /** The browser goes. A run that comes in from here on starts a new one. */
  const stop = async () => {
    const stopping = context;
    context = undefined;
    cool();
    idle.length = 0;
    await (
      await stopping
    )
      ?.browser()
      ?.close()
      .catch(() => {});
  };

  const start = () => {
    if (context) return context;
    const launched: Promise<BrowserContext | null> = (async () => {
      try {
        const { chromium } = await import('playwright-core');
        const browser = await chromium.launch({ channel: 'chrome' });
        // A browser that went away by itself (it crashed, someone quit it) is started again by the next run.
        browser.on('disconnected', () => {
          if (context !== launched) return;
          context = undefined;
          cool();
          idle.length = 0;
        });
        const created = await browser.newContext({
          viewport: { width: REPORT_WIDTH, height: 800 },
          ignoreHTTPSErrors: true,
        });
        await created.exposeBinding('__turbobookUp', ({ page }, message) =>
          inbox.get(page)?.(message),
        );
        await created.addInitScript(LISTEN);
        if (serve) {
          await created.route(`${serve.origin}/**`, async (route) => {
            const found = await serve.file(
              decodeURIComponent(new URL(route.request().url()).pathname),
            );
            await route.fulfill(found ?? { status: 404, body: 'Not found' });
          });
        }
        return created;
      } catch (error) {
        // Asked once. A machine without Chrome does not get one while the server runs.
        unavailable = true;
        warm.resolve();
        onUnavailable?.(firstLine(error));
        return null;
      }
    })();
    return (context = launched);
  };

  /**
   * One story in one page: a fresh document, so nothing of an earlier story is in it. Resolves to
   * what the story reported, the latest of each kind. When the page never got as far as rendering
   * the story (it did not load, it said nothing, it took too long), that is nothing: the collector
   * giving up is not a fact about the story.
   */
  async function runIn(page: Page, storyId: StoryId): Promise<Fact[]> {
    const facts = new Map<string, Fact>();
    const timers = new AbortController();
    // The timers of a run keep nothing alive: a run that is cut off by `close` ends with the process.
    const wait = (ms: number) => delay(ms, undefined, { signal: timers.signal, ref: false });
    const { promise: over, resolve } = Promise.withResolvers<void>();
    inbox.set(page, (message) => {
      if ((message as { turbobookSettled?: string })?.turbobookSettled === storyId)
        return resolve();
      // A stream lives in the tab that runs the story. The server keeps facts.
      if (
        !isUp(message) ||
        message.type !== 'report' ||
        message.mode !== 'fact' ||
        message.storyId !== storyId
      )
        return;
      facts.set(message.kind, { kind: message.kind, scope: message.scope, value: message.value });
    });
    try {
      const silent = page.goto(url(storyId)).then(async (response) => {
        if (response && response.status() >= 400) return resolve();
        await wait(SILENCE_MS);
        if (facts.size === 0) resolve();
      });
      // A navigation that failed ends the run; so does the timer. One that was cut off by the end of the run is nothing.
      silent.catch(() => timers.signal.aborted || resolve());
      await Promise.race([over, wait(patience)]);
    } finally {
      timers.abort();
      inbox.delete(page);
    }
    const phase = (facts.get('core/render')?.value as RenderFact | undefined)?.phase;
    return phase && phase !== 'loading' ? [...facts.values()] : [];
  }

  async function work(storyId: StoryId): Promise<Fact[] | null> {
    const browser = closed ? null : await start();
    if (!browser || closed) return null;
    let page: Page | undefined;
    try {
      page = idle.pop() ?? (await browser.newPage());
      const facts = await runIn(page, storyId);
      // A page that went away mid-run says nothing about the story.
      if (page.isClosed()) return null;
      runs.set(page, (runs.get(page) ?? 0) + 1);
      // A page that has run its share goes, and so does one a story did not come up in: it may be broken.
      if (facts.length > 0 && runs.get(page)! < PAGE_RUNS) idle.push(page);
      else void page.close().catch(() => {});
      return facts;
    } catch {
      await page?.close().catch(() => {});
      return null;
    }
  }

  const pump = () => {
    while (running < concurrency && queue.length > 0) {
      const storyId = queue.shift()!;
      running++;
      void work(storyId).then((facts) => {
        warm.resolve();
        running--;
        jobs.get(storyId)?.resolve(facts);
        jobs.delete(storyId);
        pump();
        if (running > 0 || closed) return;
        // Nothing left to run. The pages stay for a moment, because a page that is there runs the
        // next story several times faster than a new one. Then they go, so nothing of a story runs
        // on and no page is connected to the dev server; and then the browser.
        clearTimeout(idling);
        idling = setTimeout(() => {
          for (const page of idle.splice(0)) void page.close().catch(() => {});
          idling = setTimeout(stop, IDLE_MS).unref();
        }, REST_MS).unref();
      });
    }
  };

  return {
    concurrency,

    /**
     * Resolves when the browser has run its first story since it started, or when it is known that
     * there is none. A read that waits a short time for a run it asked for starts counting here: a
     * browser that starts, and loads everything for the first time, is not the story being slow.
     */
    ready: async () => void (closed || unavailable || (await warm.promise)),

    /** There is a browser to run a story in, or one can be started. */
    available: () => !closed && !unavailable,

    /**
     * Runs a story and resolves to the facts it reported, the latest of each kind. That is an empty
     * list when the story did not come up, and `null` when there is no browser to run it in.
     * A story that is already waiting or running is not run twice.
     */
    run(storyId: StoryId): Promise<Fact[] | null> {
      if (closed || unavailable) return Promise.resolve(null);
      const job = jobs.get(storyId);
      if (job) return job.done;
      const { promise: done, resolve } = Promise.withResolvers<Fact[] | null>();
      clearTimeout(idling);
      jobs.set(storyId, { done, resolve });
      queue.push(storyId);
      pump();
      return done;
    },

    /** Ends every run, also the ones under way, and closes the browser. */
    async close() {
      closed = true;
      warm.resolve();
      clearTimeout(idling);
      queue.length = 0;
      for (const job of jobs.values()) job.resolve(null);
      jobs.clear();
      await stop();
    },
  };
}
