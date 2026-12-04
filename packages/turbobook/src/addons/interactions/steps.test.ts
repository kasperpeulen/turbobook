import assert from 'node:assert/strict';

import { test } from 'vitest';

import type { Step } from '../../shared/contracts.ts';
import { debuggerOf, rowsOf, type Run } from './steps.ts';

// A play function: a group around a query and a click, then a query that waits and an assertion.
//   1 step (waits)   2 getByRole   3 click (waits)   4 findByRole (waits)   5 expect
const call = (id: number, name: string, extra: Partial<Step> = {}): Step =>
  ({ id, name, args: [], status: 'passed', ms: 1, ...extra }) as Step;
const all: Step[] = [
  call(1, 'step', { waits: true }),
  call(2, 'canvas.getByRole', { parent: 1 }),
  call(3, 'userEvent.click', { parent: 1, waits: true }),
  call(4, 'canvas.findByRole', { waits: true }),
  call(5, 'expect.toBeVisible'),
];
const upTo = (count: number, over = false): Run => ({ steps: all.slice(0, count), over });
const look = (run: Run | undefined, pauseAfter?: number) =>
  debuggerOf({ run, rows: rowsOf(run, all, true), pauseAfter });

test('without a run in the tab the list is the last run, as it ended', () => {
  assert.deepEqual(
    rowsOf(undefined, all, false).map((row) => [row.id, row.status, row.depth]),
    [
      [1, 'passed', 0],
      [2, 'passed', 1],
      [3, 'passed', 1],
      [4, 'passed', 0],
      [5, 'passed', 0],
    ],
  );
});

test('a run somebody watches shows its own steps, and the rest of the last run as waiting', () => {
  const rows = rowsOf(upTo(2), all, true);
  assert.deepEqual(
    rows.map((row) => row.status),
    ['passed', 'passed', 'waiting', 'waiting', 'waiting'],
  );
  // A step that waits keeps its place in its group, and says nothing of how it ended last time.
  assert.deepEqual([rows[2].depth, 'ms' in rows[2]], [1, false]);
});

test('a run nobody asked for leaves the steps it has not come to as they ended last time', () => {
  const failedLast = [
    ...all.slice(0, 4),
    { ...all[4], status: 'failed', error: { message: 'no' } } as Step,
  ];
  assert.deepEqual(
    rowsOf(upTo(2), failedLast, false).map((row) => row.status),
    ['passed', 'passed', 'passed', 'passed', 'failed'],
  );
  // What it has come to is its own: a step that is running now is running.
  assert.equal(
    rowsOf({ steps: [{ ...all[0], status: 'running' } as Step], over: false }, all, false)[0]
      .status,
    'running',
  );
});

test('a run that is over shows its own steps and nothing else', () => {
  assert.equal(rowsOf(upTo(3, true), all, true).length, 3);
  assert.equal(rowsOf(upTo(3, true), all, false).length, 3);
  // A run with more steps than the last one: nothing of the last one is left.
  assert.equal(rowsOf(upTo(5), all.slice(0, 2), true).length, 5);
});

test('a run that is over is not held, whatever it was told', () => {
  const { held, forward, end } = look(upTo(5, true), 2);
  assert.deepEqual([held, forward, end], [false, undefined, undefined]);
  // Back from the end: before the last step that can wait, in a run that starts again.
  assert.deepEqual(look(upTo(5, true)).back, { pauseAfter: 3, rerun: true });
});

test('the run is held when it has come as far as it was told, and no step is in the middle', () => {
  assert.equal(look(upTo(2), 2).held, true);
  assert.equal(look(upTo(1), 2).held, false, 'it has not come that far');
  assert.equal(
    look({ steps: [all[0], all[1], { ...all[2], status: 'running' } as Step], over: false }, 2)
      .held,
    false,
    'a click is in the middle',
  );
  // A group is running for as long as the steps in it: held inside it is still held.
  assert.equal(
    look({ steps: [{ ...all[0], status: 'running' } as Step, all[1]], over: false }, 2).held,
    true,
  );
  assert.equal(look(upTo(2)).held, false, 'nobody asked');
});

test('it stands where the run is, not where it was sent: a step that cannot wait has run on', () => {
  // Told to hold after step 1, the run went on through the query and holds before the click.
  assert.equal(look(upTo(2), 1).before, 3);
});

test('forward runs the step it is held before', () => {
  assert.deepEqual(look(upTo(2), 2).forward, { pauseAfter: 3, rerun: false });
  // Held before the last step that can wait: nothing is left to hold for, so the run is let go.
  assert.deepEqual(look(upTo(3), 3).forward, { pauseAfter: undefined, rerun: false });
  // A list that knows nothing of what comes: one step at a time.
  assert.deepEqual(
    debuggerOf({ run: upTo(3), rows: rowsOf(upTo(3), [], true), pauseAfter: 3 }).forward,
    { pauseAfter: 4, rerun: false },
  );
  // Held under the last row the list has: the line goes there.
  assert.equal(
    debuggerOf({ run: upTo(3), rows: rowsOf(upTo(3), [], true), pauseAfter: 3 }).before,
    4,
  );
});

test('back is the step before, among those the run can be held before', () => {
  // Held before the click (3): back is before the group (1), not before the query (2).
  assert.deepEqual(look(upTo(2), 2).back, { pauseAfter: 0, rerun: true });
  // Held before the first step: there is nowhere to go back to.
  const { back, start, before } = look(upTo(0), 0);
  assert.deepEqual([back, start, before], [undefined, undefined, 1]);
});

test('going to a step ahead moves the hold, and going to one behind starts again', () => {
  assert.deepEqual(look(upTo(2), 2).goTo(4), { pauseAfter: 3, rerun: false });
  assert.deepEqual(look(upTo(3), 3).goTo(1), { pauseAfter: 0, rerun: true });
  assert.deepEqual(look(undefined).goTo(3), { pauseAfter: 2, rerun: true });
});

test('the end lets a run go that was told to hold, and only that', () => {
  assert.deepEqual(look(upTo(2), 2).end, { pauseAfter: undefined, rerun: false });
  assert.equal(look(upTo(2)).end, undefined);
  assert.equal(look(undefined).end, undefined);
});

test('a click that comes before the story has followed the last one counts from where the run was told to hold', () => {
  // Held before the assertion's query (4), back was clicked: told to hold before the click (3), and the run of before is still there.
  assert.deepEqual(
    look(upTo(3), 2).back,
    { pauseAfter: 0, rerun: true },
    'back again: before the group (1), not before the click once more',
  );
  // The same from a run that is over: the list is still the finished run's when the second click comes.
  assert.deepEqual(look(upTo(5, true), 2).back, { pauseAfter: 0, rerun: true });
  // Told to hold before the click (3) and not there yet: forward is one stop further, before the query (4).
  assert.deepEqual(look(upTo(0), 2).forward, { pauseAfter: 3, rerun: false });
  // Back and then forward, both before the story followed: where it started.
  assert.deepEqual(look(upTo(3), 0).forward, { pauseAfter: 1, rerun: false });
});

test('the start is a run from the start, held before its first step, and run again is a run to the end', () => {
  assert.deepEqual(look(upTo(5, true)).start, { pauseAfter: 0, rerun: true });
  assert.deepEqual(look(upTo(2), 2).rerun, { pauseAfter: undefined, rerun: true });
  // A test with nothing the debugger can stand before has nowhere to go.
  const sync = [call(1, 'canvas.getByRole'), call(2, 'expect.toBeVisible')];
  const { start, back } = debuggerOf({
    run: { steps: sync, over: true },
    rows: rowsOf({ steps: sync, over: true }, sync, false),
    pauseAfter: undefined,
  });
  assert.deepEqual([start, back], [undefined, undefined]);
});
