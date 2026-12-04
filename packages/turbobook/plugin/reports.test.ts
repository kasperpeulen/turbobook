import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { test } from 'vitest';

import type { ServerReport } from '../src/shared/contracts.ts';
import { createReports } from './reports.ts';

const fact = (overrides: Partial<ServerReport>): ServerReport => ({
  kind: 'core/height',
  storyId: 'a--b',
  value: { height: 10, width: 958 },
  at: 1,
  rev: 'one',
  ...overrides,
});

test('a fact is handed out for the revision its run saw, and for no other', () => {
  const reports = createReports();
  reports.put(fact({}));
  assert.deepEqual(Object.keys(reports.valid('a--b', 'one')), ['core/height']);
  assert.deepEqual(reports.valid('a--b', 'two'), {});
  assert.deepEqual(reports.valid('other--story', 'one'), {});
});

test('the next fact of a kind takes the place of the one before', () => {
  const reports = createReports();
  reports.put(fact({}));
  reports.put(fact({ rev: 'two', value: { height: 20, width: 958 } }));
  assert.deepEqual(reports.valid('a--b', 'one'), {});
  assert.deepEqual(reports.valid('a--b', 'two')['core/height'].value, { height: 20, width: 958 });
});

test('`put` says whether what is known changed', () => {
  const reports = createReports();
  assert.equal(reports.put(fact({})), true);
  assert.equal(reports.put(fact({ at: 2 })), false);
  assert.equal(reports.put(fact({ value: { height: 11, width: 958 } })), true);
  assert.equal(reports.put(fact({ value: { height: 11, width: 958 }, rev: 'two' })), true);
});

test('the facts of the project are kept apart from those of any story', () => {
  const reports = createReports();
  reports.put(fact({ kind: 'core/project', storyId: null, value: { parameters: {} } }));
  assert.deepEqual(Object.keys(reports.valid(null, 'one')), ['core/project']);
  reports.prune(() => false);
  assert.deepEqual(Object.keys(reports.valid(null, 'one')), ['core/project']);
});

test('facts outlive the server, and those of a story that is gone are forgotten', () => {
  const file = path.join(
    mkdtempSync(path.join(tmpdir(), 'turbobook-reports-')),
    'nested/reports.json',
  );
  const first = createReports(file);
  first.put(fact({}));
  first.put(fact({ storyId: 'gone--story' }));
  first.prune((id) => id === 'a--b');
  first.flush();
  const second = createReports(file);
  assert.deepEqual(Object.keys(second.valid('a--b', 'one')), ['core/height']);
  assert.deepEqual(second.valid('gone--story', 'one'), {});
});

test('everything kept for a story can be asked for, whatever its revision', () => {
  const reports = createReports();
  reports.put(fact({}));
  reports.put(
    fact({ kind: 'core/render', rev: 'two', value: { phase: 'failed', status: 'error' } }),
  );
  assert.deepEqual(
    reports.kept('a--b').map((report) => report.kind),
    ['core/height', 'core/render'],
  );
  assert.deepEqual(reports.kept('other--story'), []);
});

test('two processes that keep one file each keep the stories they ran: a dev server and a command line next to it', () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'turbobook-reports-')), 'reports.json');
  const server = createReports(file);
  const commandLine = createReports(file);
  server.put(fact({ storyId: 'a--one' }));
  server.flush();
  commandLine.put(fact({ storyId: 'a--two' }));
  commandLine.flush();
  const read = createReports(file);
  assert.deepEqual(Object.keys(read.valid('a--one', 'one')), ['core/height']);
  assert.deepEqual(Object.keys(read.valid('a--two', 'one')), ['core/height']);
});
