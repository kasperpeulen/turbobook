// The run someone asked for, over a stand-in for what runs a story: how far it says it is, what
// joins it, what a stop leaves of it, what it keeps, and when watch mode asks.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

import { test } from 'vitest';

import type { Fact } from './collector.ts';
import { createTests, type Runner } from './tests.ts';

const FACTS: Fact[] = [{ kind: 'core/render', scope: 'story', value: { phase: 'played' } }];

/** A runner whose stories report when the test says so, in a project whose stories are all at one revision. */
function start(quiet = 20) {
  const batches: string[][] = [];
  const open = new Map<string, () => void>();
  const kept: [storyId: string, rev: string][] = [];
  const now = { rev: 'first', gone: [] as string[], facts: FACTS };
  let told = 0;
  const run: Runner = async (storyIds, { signal, reported }) => {
    batches.push(storyIds);
    // One at a time, as a runner with one worker would.
    for (const storyId of storyIds) {
      if (signal.aborted) return;
      await new Promise<void>((resolve) => open.set(storyId, resolve));
      reported(storyId, now.facts);
    }
  };
  const tests = createTests({
    run,
    rev: async (storyId) => (now.gone.includes(storyId) ? undefined : now.rev),
    keep: (storyId, rev) => void kept.push([storyId, rev]),
    changed: () => void told++,
    quiet,
  });
  /** The story that is running reports. */
  const end = async (storyId: string) => {
    open.get(storyId)!();
    open.delete(storyId);
    await delay(0);
  };
  const counts = () => [tests.state().total, tests.state().done];
  return { tests, batches, kept, now, end, counts, told: () => told };
}

test('a run says how far it is, keeps what each story reported, and says how long it took', async () => {
  const { tests, kept, end, counts, told } = start();
  assert.deepEqual(tests.state(), { total: 0, done: 0, running: false, watching: false });
  tests.ask(['a', 'b', 'a']);
  await delay(0);
  assert.deepEqual(
    [counts(), tests.state().running, tests.state().ms, told()],
    [[2, 0], true, undefined, 1],
  );
  await end('a');
  assert.deepEqual([counts(), kept], [[2, 1], [['a', 'first']]]);
  await end('b');
  await tests.idle();
  assert.deepEqual(
    [counts(), tests.state().running, typeof tests.state().ms, kept],
    [
      [2, 2],
      false,
      'number',
      [
        ['a', 'first'],
        ['b', 'first'],
      ],
    ],
  );
});

test('stories asked for while a run is under way join it, and each runs once', async () => {
  const { tests, batches, end, counts } = start();
  tests.ask(['a', 'b']);
  await delay(0);
  tests.ask(['b', 'c']);
  assert.deepEqual(counts(), [3, 0]);
  await end('a');
  await end('b');
  await end('c');
  await tests.idle();
  assert.deepEqual(
    [batches, counts()],
    [
      [['a', 'b'], ['c']],
      [3, 3],
    ],
  );
  // The next run starts from nothing, also for a story the last one ran.
  tests.ask(['a']);
  await delay(0);
  assert.deepEqual(counts(), [1, 0]);
  await end('a');
  await tests.idle();
});

test('a run that is stopped is of what it ran, and the stop resolves when it is over', async () => {
  const { tests, end, counts } = start();
  tests.ask(['a', 'b', 'c']);
  await delay(0);
  await end('a');
  let stopped = false;
  const stop = tests.stop().then(() => (stopped = true));
  await delay(0);
  // What is under way ends by itself.
  assert.equal(stopped, false);
  await end('b');
  await stop;
  assert.deepEqual([counts(), tests.state().running], [[2, 2], false]);
});

test('a story whose source changed while it ran is not kept: it runs again', async () => {
  const { tests, batches, kept, now, end, counts } = start();
  tests.ask(['a']);
  await delay(0);
  now.rev = 'second';
  await end('a');
  assert.deepEqual([kept, counts()], [[], [1, 0]]);
  await end('a');
  await tests.idle();
  assert.deepEqual([batches, kept, counts()], [[['a'], ['a']], [['a', 'second']], [1, 1]]);
});

test('a story that is gone has had its run, and one that did not come up is told to the keeper without facts', async () => {
  const { tests, batches, kept, now, end, counts } = start();
  now.gone.push('a');
  now.facts = [];
  tests.ask(['a', 'b']);
  await delay(0);
  await end('b');
  await tests.idle();
  assert.deepEqual([batches, kept, counts()], [[['b']], [['b', 'first']], [2, 2]]);
});

test('a runner that has nothing to run a story in ends the run with why', async () => {
  const tests = createTests({
    run: async () => Promise.reject(new Error('No browser.')),
    rev: async () => 'first',
    keep: () => {},
    changed: () => {},
  });
  tests.ask(['a', 'b']);
  await tests.idle();
  assert.deepEqual(
    [tests.state().total, tests.state().done, tests.state().running, tests.state().error],
    [0, 0, false, 'No browser.'],
  );
  // The next run starts clean.
  tests.ask(['a']);
  assert.equal(tests.state().error, undefined);
  await tests.idle();
});

test('watch mode asks for what changes reached once the saving stops, and only while it is on', async () => {
  const { tests, batches, end } = start(30);
  tests.reached(['a']);
  await delay(50);
  assert.deepEqual(batches, []);
  tests.watch(true);
  assert.equal(tests.state().watching, true);
  tests.reached(['a']);
  await delay(15);
  tests.reached(['a', 'b']);
  await delay(15);
  // The saving has not stopped for long enough yet.
  assert.deepEqual(batches, []);
  await delay(40);
  assert.deepEqual(batches, [['a', 'b']]);
  await end('a');
  await end('b');
  await tests.idle();
  // Switched off, what was reached and still waits is forgotten.
  tests.reached(['c']);
  tests.watch(false);
  await delay(50);
  assert.deepEqual(batches, [['a', 'b']]);
});

test('a stop takes what still waits off the run: a story asked for again counts once it has run, not before', async () => {
  const { tests, end, counts } = start();
  tests.ask(['a', 'b', 'c']);
  await delay(0);
  await end('a');
  // Asked for again while the first run of it is over: it waits.
  tests.ask(['a']);
  const stop = tests.stop();
  await delay(0);
  await end('b');
  await stop;
  assert.deepEqual(counts(), [2, 2]);
});

test('a story asked for again while its revision is worked out does not join twice', async () => {
  // The revision takes its time until the test lets it go.
  const gate = Promise.withResolvers<void>();
  const batches: string[][] = [];
  const tests = createTests({
    run: async (storyIds, { reported }) =>
      void (batches.push(storyIds), storyIds.forEach((storyId) => reported(storyId, FACTS))),
    rev: async () => (await gate.promise, 'first'),
    keep: () => {},
    changed: () => {},
  });
  tests.ask(['a']);
  await delay(0);
  tests.ask(['a']);
  gate.resolve();
  await delay(0);
  await tests.idle();
  assert.deepEqual([batches, tests.state().total, tests.state().done], [[['a']], 1, 1]);
});
