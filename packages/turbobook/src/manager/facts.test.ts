// The rule of which run a fact is of (`facts.ts`), case by case.
import { describe, expect, test } from 'vitest';

import { defineReport, reports } from '../shared/contracts.ts';
import { factOf, GONE, heard, NOTHING, started, type Kept } from './facts.ts';

const a11y = defineReport<{ count: number }>('a11y/result');
const steps = defineReport<number>('core/steps', { mode: 'stream' });
const say = (
  kept: Kept,
  ...said: [def: { kind: string; mode: 'fact' | 'stream' }, value: unknown][]
) => said.reduce((kept, [def, value]) => heard(kept, def, value as never), kept);
const played: [typeof reports.render, unknown] = [reports.render, { phase: 'played' }];

describe('what a tab keeps of the runs of a story', () => {
  test('a run replaces a fact when it says it', () => {
    const one = say(NOTHING, [a11y, { count: 1 }], played);
    const two = say(started(one), [a11y, { count: 2 }]);
    expect(two.facts[a11y.kind]).toEqual({ count: 2 });
  });

  test('a new run does not empty what the run before said: until it says a fact, the fact is the one before', () => {
    const one = say(NOTHING, [a11y, { count: 1 }], played);
    const two = say(started(one), [reports.render, { phase: 'loading' }]);
    expect(two.facts[a11y.kind]).toEqual({ count: 1 });
  });

  test('at its end, what a run did not say is gone', () => {
    const one = say(NOTHING, [a11y, { count: 1 }], played);
    const two = say(started(one), played);
    expect(two.facts[a11y.kind]).toBe(GONE);
    expect(two.facts[reports.render.kind]).toEqual({ phase: 'played' });
  });

  test('a run that fails ends too', () => {
    const one = say(NOTHING, [a11y, { count: 1 }], played);
    const two = say(started(one), [reports.render, { phase: 'failed', status: 'error' }]);
    expect(two.facts[a11y.kind]).toBe(GONE);
  });

  test('a run that a docs page shows to be read ends without taking anything away', () => {
    const one = say(NOTHING, [a11y, { count: 1 }], played);
    const two = heard(started(one), reports.render, { phase: 'played' }, { shownOnly: true });
    expect(two.facts[a11y.kind]).toEqual({ count: 1 });
  });

  test('what a run says after its end is kept (a check that says the story changed since)', () => {
    const one = say(NOTHING, [a11y, { count: 1 }], played, [a11y, { count: 1, changed: true }]);
    expect(one.facts[a11y.kind]).toEqual({ count: 1, changed: true });
  });

  test('the run under way is its own: its facts so far, and its streams', () => {
    const one = say(NOTHING, [a11y, { count: 1 }], [steps, 1], played);
    const two = say(started(one), [steps, 2]);
    expect(two.run).toEqual({ facts: {}, streams: { [steps.kind]: [2] } });
    expect(two.facts[steps.kind]).toBeUndefined();
  });
});

describe('what a reader gets', () => {
  const run = { of: 'run' as const, written: true };

  test('the server’s, while no frame of this tab has said the fact', () => {
    expect(factOf(undefined, 'server', run)).toBe('server');
  });

  test('the tab’s, once a frame has said it', () => {
    expect(factOf('tab', 'server', run)).toBe('tab');
  });

  test('nothing, when the frame’s last run ended without it: not the server’s', () => {
    expect(factOf(GONE, 'server', run)).toBeUndefined();
  });

  test('the server’s only for the story as written: a page with args of its own has nothing until its run says it', () => {
    expect(factOf(undefined, 'server', { of: 'run', written: false })).toBeUndefined();
    expect(factOf('tab', 'server', { of: 'run', written: false })).toBe('tab');
  });

  test('a fact of the story itself is the server’s on every page of it', () => {
    expect(factOf(undefined, 'server', { of: 'story', written: false })).toBe('server');
    expect(reports.prepared.of).toBe('story');
    expect(reports.render.of).toBe('run');
  });
});
