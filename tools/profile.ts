// Usage: node tools/profile.ts <url> --label <name> [--runs 7] [--net fast4g] [--cpu 4] [--out dir]
// Loads a Storybook URL with a cold cache per run and reports the load milestones, as medians.
// The method is the one the baseline of the current Storybook was measured with: "story painted"
// is one frame after the story's root element got its first child, inside the preview frame.
// It works on this prototype and on a current Storybook, so both can be measured in one session.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { chromium } from 'playwright-core';

/** What this script keeps in every window: when its milestones were, and its long tasks. */
type Perf = {
  events: Record<string, number>;
  isTop: boolean;
  longTasks: { start: number; dur: number }[];
};
declare const window: Window & typeof globalThis & { __perf?: Perf };

const args = process.argv.slice(2);
const url = args[0];
const opt = (name: string, fallback: string) =>
  args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback;
const label = opt('label', 'run');
const runs = Number(opt('runs', '7'));
const net = opt('net', 'none');
const cpu = Number(opt('cpu', '1'));
const outDir = opt('out', path.join(import.meta.dirname, 'results'));
mkdirSync(outDir, { recursive: true });

const NET: Record<
  string,
  { latency: number; downloadThroughput: number; uploadThroughput: number } | null
> = {
  none: null,
  // DevTools "Fast 4G"
  fast4g: {
    latency: 60,
    downloadThroughput: (9 * 1024 * 1024) / 8,
    uploadThroughput: (1.5 * 1024 * 1024) / 8,
  },
};

const initScript = () => {
  const abs = () => performance.timeOrigin + performance.now();
  const perf: Perf = (window.__perf = { events: {}, isTop: window === window.top, longTasks: [] });
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        perf.longTasks.push({
          start: performance.timeOrigin + entry.startTime,
          dur: entry.duration,
        });
    }).observe({ type: 'longtask', buffered: true });
  } catch {}
  const mark = (name: string) => {
    if (!(name in perf.events)) perf.events[name] = abs();
  };
  const watch = (found: () => unknown, name: string, then?: () => void) => {
    const check = () => {
      if (!found()) return false;
      mark(name);
      then?.();
      return true;
    };
    // A frame's window is the one of its empty first document, reused. So the watch is attached to
    // whatever document the window has now, and again when the real one has been parsed.
    const attach = () => {
      if (name in perf.events || check()) return;
      const observer = new MutationObserver(() => check() && observer.disconnect());
      observer.observe(document, { childList: true, subtree: true });
    };
    attach();
    window.addEventListener('DOMContentLoaded', attach, true);
  };
  if (perf.isTop) {
    watch(
      () =>
        document.querySelector(
          '#storybook-explorer-tree [data-item-id], #turbobook-explorer-tree .turbobook-row',
        ),
      'sidebarTree',
    );
  } else {
    const watchStory = () =>
      watch(
        () => {
          const root = document.querySelector('#storybook-root, #turbobook-root');
          const docs = document.querySelector('#storybook-docs');
          return (root && root.childElementCount > 0) || (docs && docs.childElementCount > 0);
        },
        'storyDom',
        () => requestAnimationFrame(() => setTimeout(() => mark('storyPainted'), 0)),
      );
    watchStory();
    // The current Storybook: watch from the moment its preview creates the channel, as the baseline harness did.
    let channel: unknown;
    try {
      Object.defineProperty(window, '__STORYBOOK_ADDONS_CHANNEL__', {
        configurable: true,
        get: () => channel,
        set: (value) => {
          channel = value;
          watchStory();
        },
      });
    } catch {}
  }
};

const collect = () => {
  const nav = performance.getEntriesByType('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined;
  return {
    href: location.href,
    timeOrigin: performance.timeOrigin,
    responseEnd: nav && performance.timeOrigin + nav.responseEnd,
    dcl: nav && performance.timeOrigin + nav.domContentLoadedEventEnd,
    paints: Object.fromEntries(
      performance
        .getEntriesByType('paint')
        .map((paint) => [paint.name, performance.timeOrigin + paint.startTime]),
    ),
    resources: (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map(
      (r) => ({
        name: r.name,
        type: r.initiatorType,
        start: performance.timeOrigin + r.startTime,
        end: performance.timeOrigin + r.responseEnd,
        transfer: r.transferSize,
        decoded: r.decodedBodySize,
      }),
    ),
    perf: window.__perf,
  };
};

const median = (values: (number | null)[]) => {
  const sorted = values
    .filter((value): value is number => value != null && !Number.isNaN(value))
    .sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
};

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
type Collected = ReturnType<typeof collect>;
type Group = { requests: number; transferKB: number; decodedKB: number };
const results: {
  milestones: Record<string, number | null>;
  blockingMs: number;
  network: Record<string, Group>;
}[] = [];
for (let i = 0; i < runs; i++) {
  // A new context has an empty cache.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(initScript);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  if (NET[net]) await cdp.send('Network.emulateNetworkConditions', { offline: false, ...NET[net] });
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });

  await page.goto(url, { waitUntil: 'commit' });
  const deadline = Date.now() + 120_000;
  const frames = async () => {
    const collected: Collected[] = [];
    for (const frame of page.frames()) {
      try {
        collected.push(await frame.evaluate(collect));
      } catch {}
    }
    return collected;
  };
  while (
    Date.now() < deadline &&
    !(await frames()).some((frame) => frame.perf?.events.storyPainted)
  )
    await page.waitForTimeout(25);
  await page.waitForTimeout(1500);
  const all = await frames();
  const top = all.find((frame) => frame.perf?.isTop)!;
  const preview = all.find(
    (frame) => frame.perf && !frame.perf.isTop && /iframe\.html|\/preview\//.test(frame.href),
  );
  const rel = (value: number | undefined) =>
    value == null ? null : Math.round(value - top.timeOrigin);
  const resources = all.flatMap((frame) =>
    frame.resources.map((r) => ({ ...r, frame: frame.perf?.isTop ? 'manager' : 'preview' })),
  );
  const group = (list: typeof resources): Group => ({
    requests: list.length,
    transferKB: Math.round(list.reduce((sum, r) => sum + (r.transfer || 0), 0) / 1024),
    decodedKB: Math.round(list.reduce((sum, r) => sum + (r.decoded || 0), 0) / 1024),
  });
  const frameResource = top.resources.find((r) => /iframe\.html|\/preview\//.test(r.name));
  const painted = preview?.perf?.events.storyPainted;
  const longTasks = all
    .flatMap((frame) => frame.perf?.longTasks ?? [])
    .filter((task) => !painted || task.start < painted);
  results.push({
    milestones: {
      htmlResponseEnd: rel(top.responseEnd),
      managerFCP: rel(top.paints['first-contentful-paint']),
      managerDCL: rel(top.dcl),
      sidebarTree: rel(top.perf?.events.sidebarTree),
      iframeRequestStart: rel(frameResource?.start),
      previewHtmlEnd: rel(preview?.responseEnd),
      storyDom: rel(preview?.perf?.events.storyDom),
      storyPainted: rel(painted),
    },
    blockingMs: Math.round(longTasks.reduce((sum, task) => sum + Math.max(0, task.dur - 50), 0)),
    network: {
      manager: group(resources.filter((r) => r.frame === 'manager')),
      managerScripts: group(
        resources.filter((r) => r.frame === 'manager' && /\.m?js(\?|$)/.test(r.name)),
      ),
      preview: group(resources.filter((r) => r.frame === 'preview')),
      beforeStoryRequested: group(
        resources.filter(
          (r) => r.frame === 'manager' && frameResource && r.start < frameResource.start,
        ),
      ),
    },
  });
  await context.close();
}
await browser.close();

const keys = Object.keys(results[0].milestones);
const summary = {
  label,
  url,
  net,
  cpu,
  runs,
  median: Object.fromEntries(
    keys.map((key) => [key, median(results.map((result) => result.milestones[key]))]),
  ),
  storyPaintedAll: results.map((result) => result.milestones.storyPainted),
  blockingMs: median(results.map((result) => result.blockingMs)),
  network: results[0].network,
};
writeFileSync(path.join(outDir, `${label}.json`), JSON.stringify({ summary, results }, null, 1));
console.log(JSON.stringify(summary));
