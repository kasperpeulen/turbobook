import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Step, StepEntry } from '../../sb/src/shared/contracts.ts';
import { debuggerOf, rowsOf, runOf, viewOf, type Run } from './steps.ts';

// A play function: a group around a query and a click, then a query that waits and an assertion.
//   1 step (waits)   2 getByRole   3 click (waits)   4 findByRole (waits)   5 expect
const call = (id: number, name: string, extra: Partial<Step> = {}): Step => ({ id, name, args: [], status: 'passed', ms: 1, ...extra }) as Step;
const all: Step[] = [call(1, 'step', { waits: true }), call(2, 'canvas.getByRole', { parent: 1 }), call(3, 'userEvent.click', { parent: 1, waits: true }), call(4, 'canvas.findByRole', { waits: true }), call(5, 'expect.toBeVisible')];
const ended = (steps: Step[], failed = false): Run => ({ steps, over: true, failed });
/** A run that has done the first `count` steps. `held`: the story page says that it is held before the next one. */
const upTo = (count: number, { over = false, held = false } = {}): Run => ({ steps: [...all.slice(0, count), ...(held ? [{ ...all[count], status: 'held' } as Step] : [])], over, failed: false });
/** The debugger over a run somebody watches, with the last run known. */
const look = (run: Run | undefined, hold?: number) => debuggerOf({ rows: rowsOf(run, all, true), over: !run || run.over, hold });

test('the run in the tab is what its story page has said: nothing before its first word, and over when the test or the run is', () => {
  const entries: StepEntry[] = [{ id: 1, name: 'userEvent.click', args: [], waits: true, status: 'held' }, { id: 1, status: 'running' }, { id: 1, status: 'passed', ms: 3 }];
  assert.equal(runOf(undefined, entries, undefined), undefined);
  assert.deepEqual(runOf({ phase: 'rendered' }, entries.slice(0, 1), undefined), { steps: [{ id: 1, name: 'userEvent.click', args: [], waits: true, status: 'held' }], over: false, failed: false, error: undefined });
  assert.deepEqual(runOf({ phase: 'rendered' }, entries, undefined)?.steps, [{ id: 1, name: 'userEvent.click', args: [], waits: true, status: 'passed', ms: 3 }]);
  // The test is over before the run is: an addon's check of the story comes after it.
  assert.deepEqual([runOf({ phase: 'rendered' }, entries, { status: 'success', steps: [] })?.over, runOf({ phase: 'played' }, [], undefined)?.over], [true, true]);
  const error = { message: 'no' };
  assert.deepEqual(runOf({ phase: 'failed', error }, entries, { status: 'error', steps: [] }), { steps: [{ id: 1, name: 'userEvent.click', args: [], waits: true, status: 'passed', ms: 3 }], over: true, failed: true, error });
});

test('without a run in the tab the list is the last run, as it ended', () => {
  assert.deepEqual(rowsOf(undefined, all, false).map((row) => [row.id, row.status, row.depth]), [[1, 'passed', 0], [2, 'passed', 1], [3, 'passed', 1], [4, 'passed', 0], [5, 'passed', 0]]);
});

test('a run that is shown as a run shows its own steps, and the rest of the last run as waiting', () => {
  const rows = rowsOf(upTo(2), all, true);
  assert.deepEqual(rows.map((row) => row.status), ['passed', 'passed', 'waiting', 'waiting', 'waiting']);
  // A step that waits keeps its place in its group, and says nothing of how it ended last time.
  assert.deepEqual([rows[2].depth, 'ms' in rows[2]], [1, false]);
  // The step it is held before is the run's own: the page said it.
  assert.deepEqual(rowsOf(upTo(2, { held: true }), all, true).map((row) => row.status), ['passed', 'passed', 'held', 'waiting', 'waiting']);
});

test('a run nobody asked for leaves the steps it has not come to as they ended last time', () => {
  const failedLast = [...all.slice(0, 4), { ...all[4], status: 'failed', error: { message: 'no' } } as Step];
  assert.deepEqual(rowsOf(upTo(2), failedLast, false).map((row) => row.status), ['passed', 'passed', 'passed', 'passed', 'failed']);
  // What it has come to is its own: a step that is running now is running.
  assert.equal(rowsOf({ ...upTo(0), steps: [{ ...all[0], status: 'running' } as Step] }, all, false)[0].status, 'running');
});

test('a run that is over shows its own steps and nothing else', () => {
  assert.equal(rowsOf(upTo(3, { over: true }), all, true).length, 3);
  assert.equal(rowsOf(upTo(3, { over: true }), all, false).length, 3);
  // A run with more steps than the last one: nothing of the last one is left.
  assert.equal(rowsOf(upTo(5), all.slice(0, 2), true).length, 5);
});

test('the badge says how the last finished run went, until a run is watched or there is none to show', () => {
  const failed = ended(all, true);
  // The run a page starts with: the page goes on saying what it arrived with.
  assert.equal(viewOf(upTo(2), ended(all), false).status, 'pass');
  assert.equal(viewOf(upTo(2), failed, false).status, 'fail');
  assert.equal(viewOf(undefined, failed, false).status, 'fail');
  // Somebody watches it, or the server knew nothing: it is shown as a run.
  assert.equal(viewOf(upTo(2), failed, true).status, 'runs');
  assert.equal(viewOf(upTo(2), undefined, false).status, 'runs');
  // Over, it is itself the last run that finished.
  const done = upTo(5, { over: true });
  assert.equal(viewOf(done, done, true).status, 'pass');
});

test('it is paused when the story page says that a step is held, and only then', () => {
  assert.equal(viewOf(upTo(2, { held: true }), ended(all), true).status, 'paused');
  // Told to hold after step 2 and come that far, with no step in the middle: the play function is
  // waiting by itself. Nothing is held until the page says so.
  assert.equal(viewOf(upTo(2), ended(all), true).status, 'runs');
});

test('what a run failed with is said under the list when no step says it', () => {
  const error = { message: 'thrown by the play function itself' };
  assert.deepEqual(viewOf(undefined, { ...ended(all, true), error }, false).error, error);
  // A step that failed says it, and a group that failed with it says only that it failed.
  const steps = [{ ...all[0], status: 'failed' } as Step, ...all.slice(1, 4), { ...all[4], status: 'failed', error } as Step];
  assert.equal(viewOf(undefined, { ...ended(steps, true), error }, false).error, undefined);
  // A run that is watched says nothing of the one before it.
  assert.equal(viewOf(upTo(1), { ...ended(all, true), error }, true).error, undefined);
});

test('a run that is over has nothing to go forward to, whatever it was told', () => {
  const { forward, end } = look(upTo(5, { over: true }), 2);
  assert.deepEqual([forward, end], [undefined, undefined]);
  // Back from the end: before the last step that can wait, in a run that starts again.
  assert.deepEqual(look(upTo(5, { over: true })).back, { hold: 3, rerun: true });
});

test('forward lets the step it is held before start', () => {
  assert.deepEqual(look(upTo(2, { held: true }), 2).forward, { hold: 3, rerun: false });
  // Held before the last step that can wait: that one may start, and the run goes on to its end.
  assert.deepEqual(look(upTo(3, { held: true }), 3).forward, { hold: 4, rerun: false });
  // A list that knows nothing of what comes: the step the page holds is in it, and that is one step.
  const alone = (run: Run, hold: number) => debuggerOf({ rows: rowsOf(run, [], true), over: false, hold });
  assert.deepEqual(alone(upTo(3, { held: true }), 3).forward, { hold: 4, rerun: false });
  // Until the page says where it holds next, there is nothing known to step to.
  assert.equal(alone(upTo(3), 4).forward, undefined);
});

test('back is the step before, among those the run can be held before', () => {
  // Held before the click (3): back is before the group (1), not before the query (2).
  assert.deepEqual(look(upTo(2, { held: true }), 2).back, { hold: 0, rerun: true });
  // Held before the first step: there is nowhere to go back to.
  const { back, start } = look(upTo(0, { held: true }), 0);
  assert.deepEqual([back, start], [undefined, undefined]);
});

test('going to a step ahead moves the hold, and going to one behind starts again', () => {
  assert.deepEqual(look(upTo(2, { held: true }), 2).goTo(4), { hold: 3, rerun: false });
  assert.deepEqual(look(upTo(3, { held: true }), 3).goTo(1), { hold: 0, rerun: true });
  assert.deepEqual(look(undefined).goTo(3), { hold: 2, rerun: true });
});

test('the end lets a run go that was told to hold, and only that', () => {
  assert.deepEqual(look(upTo(2, { held: true }), 2).end, { hold: undefined, rerun: false });
  assert.equal(look(upTo(2)).end, undefined);
  assert.equal(look(undefined).end, undefined);
});

test('a click that comes before the story has followed the last one counts from where the run was told to hold', () => {
  // Held before the assertion's query (4), back was clicked: told to hold before the click (3), and the run of before is still there.
  assert.deepEqual(look(upTo(3, { held: true }), 2).back, { hold: 0, rerun: true }, 'back again: before the group (1), not before the click once more');
  // The same from a run that is over: the list is still the finished run's when the second click comes.
  assert.deepEqual(look(upTo(5, { over: true }), 2).back, { hold: 0, rerun: true });
  // Told to hold before the click (3) and not there yet: forward is one stop further, before the query (4).
  assert.deepEqual(look(upTo(0), 2).forward, { hold: 3, rerun: false });
  // Back and then forward, both before the story followed: where it started.
  assert.deepEqual(look(upTo(3, { held: true }), 0).forward, { hold: 1, rerun: false });
});

test('the start is a run from the start, held before its first step, and run again is a run to the end', () => {
  assert.deepEqual(look(upTo(5, { over: true })).start, { hold: 0, rerun: true });
  assert.deepEqual(look(upTo(2, { held: true }), 2).rerun, { hold: undefined, rerun: true });
  // A test with nothing the debugger can stand before has nowhere to go.
  const sync = [call(1, 'canvas.getByRole'), call(2, 'expect.toBeVisible')];
  const { start, back } = debuggerOf({ rows: rowsOf(ended(sync), sync, false), over: true, hold: undefined });
  assert.deepEqual([start, back], [undefined, undefined]);
});
