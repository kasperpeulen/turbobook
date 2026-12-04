import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Step } from '../../sb/src/shared/contracts.ts';
import { debuggerOf, rowsOf, type Run } from './steps.ts';

// A play function: a group around a query and a click, then a query that waits and an assertion.
//   1 step (waits)   2 getByRole   3 click (waits)   4 findByRole (waits)   5 expect
const call = (id: number, name: string, extra: Partial<Step> = {}): Step => ({ id, name, args: [], status: 'passed', ms: 1, ...extra }) as Step;
const all: Step[] = [call(1, 'step', { waits: true }), call(2, 'canvas.getByRole', { parent: 1 }), call(3, 'userEvent.click', { parent: 1, waits: true }), call(4, 'canvas.findByRole', { waits: true }), call(5, 'expect.toBeVisible')];
const upTo = (count: number, over = false): Run => ({ steps: all.slice(0, count), over });
const look = (run: Run | undefined, pauseAfter?: number) => debuggerOf({ run, rows: rowsOf(run, all), pauseAfter });

test('without a run in the tab the list is the last run, as it ended', () => {
  assert.deepEqual(rowsOf(undefined, all).map((row) => [row.id, row.status, row.depth]), [[1, 'passed', 0], [2, 'passed', 1], [3, 'passed', 1], [4, 'passed', 0], [5, 'passed', 0]]);
});

test('a run on its way shows its own steps, and the rest of the last run as waiting', () => {
  const rows = rowsOf(upTo(2), all);
  assert.deepEqual(rows.map((row) => row.status), ['passed', 'passed', 'waiting', 'waiting', 'waiting']);
  // A step that waits keeps its place in its group, and says nothing of how it ended last time.
  assert.deepEqual([rows[2].depth, 'ms' in rows[2]], [1, false]);
});

test('a run that is over shows its own steps and nothing else', () => {
  assert.equal(rowsOf(upTo(3, true), all).length, 3);
  // A run with more steps than the last one: nothing of the last one is left.
  assert.equal(rowsOf(upTo(5), all.slice(0, 2)).length, 5);
});

test('a run that is over is not held, whatever it was told', () => {
  const { held, forward, end, back } = look(upTo(5, true), 2);
  assert.deepEqual([held, forward, end], [false, undefined, undefined]);
  // Back from the end: before the last step that can wait, in a run that starts again.
  assert.deepEqual(back, { pauseAfter: 3, rerun: true });
});

test('the run is held when it has come as far as it was told, and no step is in the middle', () => {
  assert.equal(look(upTo(2), 2).held, true);
  assert.equal(look(upTo(1), 2).held, false, 'it has not come that far');
  assert.equal(look({ steps: [all[0], all[1], { ...all[2], status: 'running' } as Step], over: false }, 2).held, false, 'a click is in the middle');
  // A group is running for as long as the steps in it: held inside it is still held.
  assert.equal(look({ steps: [{ ...all[0], status: 'running' } as Step, all[1]], over: false }, 2).held, true);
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
  assert.deepEqual(debuggerOf({ run: upTo(3), rows: rowsOf(upTo(3), []), pauseAfter: 3 }).forward, { pauseAfter: 4, rerun: false });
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
