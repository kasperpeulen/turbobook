// The rule of which run a fact is of (`facts.ts`), case by case.
import { describe, expect, test } from 'vitest';

import { defineReport, reports } from '../shared/contracts.ts';
import { factOf, heard, NOTHING, started, type Kept } from './facts.ts';

const a11y = defineReport<{ count: number }>('a11y/result');
const steps = defineReport<number>('core/steps', { mode: 'stream' });
type Said = [def: { kind: string; mode: 'fact' | 'stream' }, value: unknown];
const say = (kept: Kept, ...said: Said[]) =>
  said.reduce((kept, [def, value]) => heard(kept, def, value as never), kept);
const loading: Said = [reports.render, { phase: 'loading' }];
const played: Said = [reports.render, { phase: 'played' }];
const failed: Said = [reports.render, { phase: 'failed', status: 'error' }];
const composed: Said = [reports.prepared, { name: 'Primary' }];
/** What a reader of each kind gets, with this from the server, on a page of the story as written. */
const read = (
  kept: Kept | undefined,
  server: { a11y?: unknown; prepared?: unknown } = {},
  written = true,
) => ({
  a11y: factOf(kept, a11y, server.a11y as never, { written }),
  prepared: factOf(kept, reports.prepared, server.prepared as never, { written }),
});

describe('a finding: the server’s last run, until a run of the tab has ended', () => {
  test('before any run of the tab: the server’s', () => {
    expect(read(undefined, { a11y: 'server' }).a11y).toBe('server');
  });

  test('while the tab’s first run is under way, even when it has said the finding: still the server’s', () => {
    const kept = say(NOTHING, loading, [a11y, { count: 2 }]);
    expect(read(kept, { a11y: 'server' }).a11y).toBe('server');
  });

  test('once that run has ended: its findings, all of them at once', () => {
    const kept = say(NOTHING, loading, [a11y, { count: 2 }], played);
    expect(read(kept, { a11y: 'server' }).a11y).toEqual({ count: 2 });
  });

  test('a finding the run that ended did not say is not there, also when only the server had it', () => {
    expect(read(say(NOTHING, loading, played), { a11y: 'server' }).a11y).toBeUndefined();
    expect(read(say(NOTHING, loading, failed), { a11y: 'server' }).a11y).toBeUndefined();
  });

  test('while the next run is under way: the findings of the run before, none of the new one', () => {
    const one = say(NOTHING, loading, [a11y, { count: 1 }], played);
    const two = say(started(one), loading, [a11y, { count: 2 }]);
    expect(read(two).a11y).toEqual({ count: 1 });
    expect(read(say(two, played)).a11y).toEqual({ count: 2 });
  });

  test('what a run says after its end counts for it (a check, of a page that changed since)', () => {
    const kept = say(NOTHING, loading, [a11y, { count: 1 }], played, [
      a11y,
      { count: 1, changed: true },
    ]);
    expect(read(kept).a11y).toEqual({ count: 1, changed: true });
  });

  test('a run a docs page shows to be read is no run of its own: it adds what it said, and takes nothing away', () => {
    const one = say(NOTHING, loading, [a11y, { count: 1 }], played);
    const shown = heard(started(one), reports.render, { phase: 'played' }, { shownOnly: true });
    expect(read(shown).a11y).toEqual({ count: 1 });
    // Before any run that ended, a shown run leaves the server's.
    const first = heard(started(NOTHING), reports.render, { phase: 'played' }, { shownOnly: true });
    expect(read(first, { a11y: 'server' }).a11y).toBe('server');
    expect(read(heard(first, a11y, { count: 3 }), { a11y: 'server' }).a11y).toBe('server');
  });

  test('the server’s only for the story as written: a page with args of its own has nothing until a run of it ends', () => {
    expect(read(undefined, { a11y: 'server' }, false).a11y).toBeUndefined();
    expect(
      read(say(NOTHING, loading, [a11y, { count: 2 }], played), { a11y: 'server' }, false).a11y,
    ).toEqual({ count: 2 });
  });
});

describe('a fact of the story itself: the newest a run said, else the server’s, on every page', () => {
  test('from the moment a run says it, before the run ends', () => {
    expect(read(say(NOTHING, loading, composed), { prepared: 'server' }).prepared).toEqual({
      name: 'Primary',
    });
  });

  test('a run that did not say it (it failed before it composed the story) leaves it as it was', () => {
    expect(read(say(NOTHING, loading, failed), { prepared: 'server' }).prepared).toBe('server');
    const one = say(NOTHING, loading, composed, played);
    expect(read(say(started(one), loading, failed), { prepared: 'server' }).prepared).toEqual({
      name: 'Primary',
    });
  });

  test('the server’s holds on a page with args of its own', () => {
    expect(read(undefined, { prepared: 'server' }, false).prepared).toBe('server');
    expect(reports.prepared.of).toBe('story');
    expect(reports.render.of).toBe('run');
  });
});

describe('the run under way', () => {
  test('has its own facts and streams, and a new run starts with none', () => {
    const one = say(NOTHING, loading, [a11y, { count: 1 }], [steps, 1], played);
    const two = say(started(one), loading, [steps, 2]);
    expect(two.run).toEqual({
      facts: { [reports.render.kind]: { phase: 'loading' } },
      streams: { [steps.kind]: [2] },
      over: false,
    });
  });

  test('a page that loaded and said nothing is a run of its own: its failure ends it, and the findings before go', () => {
    // What `record` does: a new run, and the failure the frame made up for it.
    const one = say(NOTHING, loading, [a11y, { count: 3 }], played);
    const silent = heard(started(one), reports.render, { phase: 'failed', status: 'error' });
    expect(read(silent).a11y).toBeUndefined();
  });
});
