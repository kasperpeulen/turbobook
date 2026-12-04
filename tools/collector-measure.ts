// What the server's own browser costs: a run of every story someone asks for, one story a page
// waits for, a save in watch mode. It starts the dev server of a project itself, so the project
// must not have one running.
// Usage: node tools/generate.ts 2000 && node tools/collector-measure.ts generated/large 6790
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { chromium } from 'playwright-core';

import { createCollector } from '../packages/turbobook/plugin/collector.ts';
import type { ChangeSignal, TestRun } from '../packages/turbobook/src/shared/contracts.ts';
import type { Row } from '../packages/turbobook/src/shared/tree.ts';

/** One of the numbers this prints: a section that is filled in as it is measured. */
type Section = Record<string, unknown>;
/** A change signal, with the time it arrived. */
type Signal = ChangeSignal & { at: number };

const project = path.resolve(process.argv[2] ?? 'generated/large');
const port = Number(process.argv[3] ?? 6790);
const origin = `http://localhost:${port}/__turbobook`;
const cache = path.join(project, 'node_modules/.cache/turbobook/reports.json');
const out: Section = { project: path.basename(project) };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const median = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];

/** Every process below `pid`, with its memory in MB and whether it is the browser. */
function processes(pid: number | undefined) {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,time=,command='])
    .toString()
    .trim()
    .split('\n')
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line))
    .filter((row) => row !== null);
  const below = new Set<number | undefined>([pid]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [, child, parent] of rows)
      if (below.has(Number(parent)) && !below.has(Number(child)))
        grew = Boolean(below.add(Number(child)));
  }
  return rows
    .filter(([, child]) => below.has(Number(child)))
    .map(([, , , rss, time, command]) => ({
      mb: Number(rss) / 1024,
      cpu: time,
      chrome: /Chrome|chrome/.test(command),
    }));
}
const memory = (pid: number | undefined) => {
  const all = processes(pid);
  const sum = (list: typeof all) => Math.round(list.reduce((total, { mb }) => total + mb, 0));
  return {
    serverMb: sum(all.filter((p) => !p.chrome)),
    browserMb: sum(all.filter((p) => p.chrome)),
    browserProcesses: all.filter((p) => p.chrome).length,
  };
};
const cpuSeconds = (pid: number | undefined) =>
  Math.round(
    processes(pid)
      .filter((p) => !p.chrome)
      .reduce(
        (total, { cpu }) =>
          total +
          cpu
            .split(/[:.]/)
            .map(Number)
            .reduce((sum, part, i, parts) => sum + part * [60, 1, 0.01][i + 3 - parts.length], 0),
        0,
      ) * 10,
  ) / 10;

/** Starts the dev server. */
function start(config: string[] = []) {
  const started = performance.now();
  const child = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', ...config],
    { cwd: project, env: { ...process.env, DEBUG: 'turbobook' } },
  );
  let log = '';
  const seen = (pattern: RegExp) =>
    new Promise<{ match: RegExpExecArray; ms: number }>((resolve) => {
      const look = () => {
        const match = pattern.exec(log.replace(/\x1b\[[0-9;]*m/g, ''));
        if (match) resolve({ match, ms: Math.round(performance.now() - started) });
        return Boolean(match);
      };
      if (!look())
        child.stdout.on('data', function listener() {
          if (look()) child.stdout.off('data', listener);
        });
    });
  child.stdout.on('data', (chunk) => (log += chunk));
  child.stderr.on('data', (chunk) => (log += chunk));
  return {
    pid: child.pid,
    ready: seen(/ready in (\d+) ms/),
    log: () => log,
    stop: () => new Promise((resolve) => (child.once('exit', resolve), child.kill('SIGTERM'))),
  };
}

/** A write of the API, as the test widget sends it. */
const post = (address: string, body: object = {}) =>
  fetch(`${origin}/api/${address}.json`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
/** The run someone asked for, once it is over. */
async function ran(): Promise<TestRun> {
  for (;;) {
    const run: TestRun = await (await fetch(`${origin}/api/tests.json`)).json();
    if (!run.running) return run;
    await sleep(100);
  }
}

/** The change signal: every event, with the time it arrived. */
async function listen() {
  const abort = new AbortController();
  const response = await fetch(`${origin}/_events`, { signal: abort.signal });
  const events: Signal[] = [];
  (async () => {
    let buffer = '';
    for await (const chunk of response.body!.pipeThrough(new TextDecoderStream())) {
      buffer += chunk;
      for (let end = buffer.indexOf('\n\n'); end >= 0; end = buffer.indexOf('\n\n')) {
        const data = /^data: (.*)$/m.exec(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        if (data) events.push({ at: performance.now(), ...JSON.parse(data[1]) });
      }
    }
  })().catch(() => {});
  return { events, close: () => abort.abort() };
}
const until = async (test: () => boolean, ms = 300_000) => {
  for (const started = Date.now(); Date.now() - started < ms; await sleep(25))
    if (test()) return true;
  return false;
};
const save = (file: string, change: (source: string) => string) => {
  const original = readFileSync(file, 'utf8');
  const started = performance.now();
  writeFileSync(file, change(original));
  return { started, restore: () => writeFileSync(file, original) };
};

// 1. Starting the browser, without a server: what the first run pays once.
{
  const samples: number[] = [];
  for (let i = 0; i < 5; i++) {
    const started = performance.now();
    const browser = await chromium.launch({ channel: 'chrome' });
    await (await browser.newContext()).newPage();
    samples.push(Math.round(performance.now() - started));
    await browser.close();
  }
  out.browserStartMs = { median: median(samples), samples };
}

// 2. A cold start: no report was ever kept, and someone asks for a run of every story.
rmSync(cache, { force: true });
let server = start();
const cold: Section = (out.coldStart = { viteReadyMs: Number((await server.ready).match[1]) });
{
  const asked = performance.now();
  await post('tests/run');
  // A page asked for while the browser is busy with everything else.
  const started = performance.now();
  const html = await (await fetch(`${origin}/`, { redirect: 'follow' })).text();
  cold.firstPageMs = Math.round(performance.now() - started);
  // The label of the first generated story: an arg, which the server only knows from a run.
  cold.firstPageHasValues = html.includes('Widget001 Default');
  let peak: Partial<ReturnType<typeof memory>> & { browserMb: number } = { browserMb: 0 };
  const sampling = setInterval(() => {
    const now = memory(server.pid);
    if (now.browserMb > peak.browserMb) peak = now;
  }, 500);
  const run = await ran();
  clearInterval(sampling);
  cold.stories = run.done;
  cold.failed = Object.values(
    (await (await fetch(`${origin}/api/statuses.json`)).json()) as Record<string, string>,
  ).filter((status) => status === 'error').length;
  cold.allStoriesRunAfterAskedMs = Math.round(performance.now() - asked);
  cold.msPerStoryWallClock = Number((run.ms! / run.done).toFixed(1));
  cold.peakWhileRunning = peak;
  cold.serverCpuSeconds = cpuSeconds(server.pid);
  await sleep(3000);
  out.browserWithNothingToRun = memory(server.pid);
}

// 3. One story at a time against the warm dev server: what a page waits for when it asks.
{
  const rows: Row[] = await (await fetch(`${origin}/api/sidebar.json`)).json();
  const ids = rows
    .filter((row) => row[2] === 's')
    .slice(0, 60)
    .map((row) => row[0]);
  const collector = createCollector({ url: (id) => `${origin}/preview/${id}/`, concurrency: 1 });
  await collector.run(ids[0]);
  const times: number[] = [];
  for (const id of ids.slice(1)) {
    const started = performance.now();
    await collector.run(id);
    times.push(performance.now() - started);
  }
  await collector.close();
  out.oneStoryMs = {
    median: Number(median(times).toFixed(1)),
    p95: Number(times.toSorted((a, b) => a - b)[Math.floor(times.length * 0.95)].toFixed(1)),
    samples: times.length,
  };
}

// 4. Saves in watch mode. A file one component uses, then the preview file, which every story uses.
{
  await post('tests/watch', { watching: true });
  const signal = await listen();
  await sleep(500);
  const stories = (events: Signal[]) => events.filter((event) => event.key.startsWith('story:'));
  const leaf = execFileSync('find', [
    path.join(project, 'src'),
    '-name',
    '*.tsx',
    '-not',
    '-name',
    '*.stories.tsx',
    '-not',
    '-name',
    'main.tsx',
  ])
    .toString()
    .trim()
    .split('\n')
    .sort()[0];
  const saves: [string, string, (source: string) => string][] = [
    [
      'oneComponent',
      leaf,
      (source) =>
        source
          .replace('borderRadius: 999', 'borderRadius: 998')
          .replace('border-radius: 3em', 'border-radius: 2.9em'),
    ],
    [
      'previewFile',
      path.join(project, '.turbobook/preview.tsx'),
      (source) => source.replace("layout: 'padded'", "layout: 'padded', measured: true"),
    ],
  ];
  for (const [name, file, change] of saves) {
    const mark = signal.events.length;
    const cpu = cpuSeconds(server.pid);
    const { started, restore } = save(file, change);
    await until(() => stories(signal.events.slice(mark)).length > 0, 10_000);
    const first = stories(signal.events.slice(mark))[0];
    // Every story is signalled twice: when its revision changed, and when its new reports are there.
    // The second comes at once for a story a page asks for. For the rest it comes in watch mode,
    // after the saving has stopped for a second, which is part of the time measured here.
    const twice = () => {
      const counts = Map.groupBy(stories(signal.events.slice(mark)), (event) => event.key);
      return [...counts.values()].every((events) => events.length >= 2);
    };
    await until(twice);
    const all = stories(signal.events.slice(mark));
    out[`save_${name}`] = {
      file: path.relative(project, file),
      storiesReached: new Set(all.map((event) => event.key)).size,
      signalAfterMs: first && Math.round(first.at - started),
      allReportsNewAfterMs: Math.round(all.at(-1)!.at - started),
      serverCpuSeconds: Number((cpuSeconds(server.pid) - cpu).toFixed(1)),
    };
    const restored = signal.events.length;
    restore();
    await until(
      () =>
        stories(signal.events.slice(restored)).length >=
        2 * new Set(all.map((event) => event.key)).size,
    );
  }
  signal.close();
}
// The browser closes when it has had nothing to run for a minute.
await sleep(62_000);
out.browserAfterAMinute = memory(server.pid);
await server.stop();

// 5. A warm start: every report is on disk, and nothing runs until someone asks.
server = start();
const warm: Section = (out.warmStart = { viteReadyMs: Number((await server.ready).match[1]) });
{
  const started = performance.now();
  const html = await (await fetch(`${origin}/`, { redirect: 'follow' })).text();
  warm.firstPageMs = Math.round(performance.now() - started);
  warm.firstPageHasValues = html.includes('Widget001 Default');
  await sleep(1000);
  warm.serverCpuSeconds = cpuSeconds(server.pid);
  warm.memory = memory(server.pid);
}
await server.stop();

// 6. The same start without the server's browser, to compare.
const without = path.join(project, 'vite.without-collector.config.ts');
writeFileSync(
  without,
  readFileSync(path.join(project, 'vite.config.ts'), 'utf8').replace(
    'turbobook({',
    'turbobook({\n      collector: false,',
  ),
);
server = start(['--config', without]);
const bare: Section = (out.withoutCollector = {
  viteReadyMs: Number((await server.ready).match[1]),
});
{
  const started = performance.now();
  await (await fetch(`${origin}/`, { redirect: 'follow' })).text();
  bare.firstPageMs = Math.round(performance.now() - started);
  await sleep(1000);
  bare.serverCpuSeconds = cpuSeconds(server.pid);
  bare.memory = memory(server.pid);
}
await server.stop();
rmSync(without);

console.log(JSON.stringify(out, null, 2));
process.exit(0);
