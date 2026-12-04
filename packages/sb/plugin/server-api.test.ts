// The server's api over a small project, with a stand-in for the browser: what a story reports is
// served for the revision its run saw, and for no other.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

import type { Json } from '../src/shared/contracts.ts';
import type { Collector, Fact } from './collector.ts';
import { createServerApi } from './server-api.ts';
import { createSignal } from './signal.ts';

/** What Node declares: here one tool of an addon. */
const declared = async () => ({ tools: [{ global: 'outline', title: 'Outline' }], initialGlobals: {} });

function start() {
  const root = mkdtempSync(path.join(tmpdir(), 'sb-server-api-'));
  mkdirSync(path.join(root, 'src'));
  writeFileSync(
    path.join(root, 'src/Thing.stories.tsx'),
    `const meta = preview.meta({ title: 'Thing' });\nexport const One = meta.story({});\nexport const Two = meta.story({});\n`,
  );
  // What the project is at: its revision, and what a run of each story reports.
  const now = { rev: 'first', label: 'Hello', fails: [] as string[], silent: [] as string[] };
  const ran: string[] = [];
  const facts = (id: string): Fact[] => [
    { kind: 'core/prepared', scope: 'story', value: { name: id, args: { label: now.label }, argTypes: {}, parameters: {}, tags: [], globals: {}, hasPlay: false } },
    { kind: 'core/project', scope: 'project', value: { globalTypes: { theme: { toolbar: { title: 'Theme' } } }, initialGlobals: {}, parameters: {} } },
    { kind: 'core/render', scope: 'story', value: now.fails.includes(id) ? { phase: 'failed', status: 'error', error: { message: 'It broke.' } } : { phase: 'played' } },
  ];
  const collector = { concurrency: 2, close: async () => {}, run: async (id: string) => (ran.push(id), now.silent.includes(id) ? [] : facts(id)) } satisfies Collector;
  const signal = createSignal();
  const bumped: string[] = [];
  const bump = signal.bump;
  signal.bump = (key) => (bumped.push(key), bump(key));
  const state = createServerApi({ root, base: '/sb', stories: ['src/**/*.stories.tsx'], routes: async () => [], declared, resolve: async () => undefined, rev: async () => now.rev, signal, collector, live: true });
  const label = async (id: string) => ((await state.api.story(id))?.prepared?.args as Record<string, Json> | undefined)?.label;
  return { root, state: { ...state, collector }, now, ran, bumped, label, signal };
}

test('what is declared in Node is served without a run, and without a key to ask again for', async () => {
  const { state, ran } = start();
  const { api, keys } = state.track();
  assert.deepEqual((await api.declared()).tools, [{ global: 'outline', title: 'Outline' }]);
  assert.deepEqual([ran, keys], [[], {}]);
});

test('a story is served with what its run reported, and the run happens once', async () => {
  const { state, ran, label } = start();
  assert.equal(await label('thing--one'), 'Hello');
  assert.equal(await label('thing--one'), 'Hello');
  assert.deepEqual(ran, ['thing--one']);
  const story = (await state.api.story('thing--one'))!;
  assert.equal(story.rev, 'first');
  assert.equal(story.page, '/sb/preview/thing--one/');
  assert.deepEqual(Object.keys(story.reports).sort(), ['core/prepared', 'core/render']);
  assert.equal(await state.api.story('no--such-story'), undefined);
});

test('a report of another revision is not served: the story runs again', async () => {
  const { now, ran, label } = start();
  assert.equal(await label('thing--one'), 'Hello');
  Object.assign(now, { rev: 'second', label: 'Goodbye' });
  assert.equal(await label('thing--one'), 'Goodbye');
  assert.deepEqual(ran, ['thing--one', 'thing--one']);
});

test('without a browser a story is served without what it would report', async () => {
  const { root } = start();
  const bare = createServerApi({ root, base: '', stories: ['src/**/*.stories.tsx'], routes: async () => [], declared, resolve: async () => undefined, rev: async () => 'first', signal: createSignal(), live: true });
  const story = (await bare.api.story('thing--one'))!;
  assert.equal(story.prepared, undefined);
  assert.deepEqual(story.reports, {});
  assert.deepEqual((await bare.api.project()).tools, []);
});

test('the toolbar of the preview file comes with any story that ran', async () => {
  const { state, ran } = start();
  assert.deepEqual((await state.api.project()).tools, [{ title: 'Theme', global: 'theme' }]);
  assert.deepEqual(ran, ['thing--one']);
});

test('the background fill runs what has no run, and says what failed', async () => {
  const { state, now, ran } = start();
  now.fails.push('thing--two');
  assert.deepEqual(await state.fill(), { ran: 2, failed: [{ id: 'thing--two', message: 'It broke.' }] });
  assert.deepEqual(await state.fill(), { ran: 0, failed: [] });
  assert.deepEqual(ran.sort(), ['thing--one', 'thing--two']);
  assert.deepEqual(await state.api.statuses(), { 'thing--two': 'error' });
  assert.equal((await state.api.story('thing--two'))!.status, 'error');
});

test('every key that something changed behind is bumped, and no other', async () => {
  const { root, state, now, bumped } = start();
  now.fails.push('thing--two');
  await state.fill();
  // The statuses that changed in one round are one change, told a moment later.
  assert.deepEqual(bumped.sort(), ['project', 'story:thing--one', 'story:thing--two']);
  await delay(1100);
  assert.deepEqual(bumped.sort(), ['project', 'statuses', 'story:thing--one', 'story:thing--two']);

  // A file only story Two loads changed.
  bumped.length = 0;
  now.fails.length = 0;
  await state.changed([path.join(root, 'src/other.css')], (story) => story?.id === 'thing--two');
  await delay(1100);
  assert.deepEqual(bumped, ['story:thing--two', 'statuses']);
});

test('an answer carries the keys it was computed from, at the versions they had', async () => {
  const { state, signal } = start();
  await state.fill();
  const tracked = state.track('link');
  await tracked.api.story('thing--one');
  assert.deepEqual(tracked.keys, { link: 0, 'story:thing--one': 1, index: 0 });
  signal.bump('story:thing--one');
  const later = state.track();
  await later.api.index();
  assert.deepEqual(later.keys, { index: 0 });
  assert.equal(signal.version('story:thing--one'), 2);
});

test('a story the browser gave up on is not kept, not asked for twice by a page, and tried again by the fill', async () => {
  const { state, now, ran, label } = start();
  now.silent.push('thing--one');
  assert.equal(await label('thing--one'), undefined);
  assert.equal(await label('thing--one'), undefined);
  assert.deepEqual(ran, ['thing--one']);
  assert.deepEqual((await state.api.story('thing--one'))!.reports, {});
  // It comes up after all, say because the dev server was still busy the first time.
  now.silent.length = 0;
  assert.equal((await state.fill()).ran, 2);
  assert.equal(await label('thing--one'), 'Hello');
});

test('a run during which the revision changed is not kept: the story runs again', async () => {
  const { state, now, ran, label } = start();
  const run = state.collector.run;
  // The file is saved while the first run is under way.
  state.collector.run = async (id) => {
    const facts = await run(id);
    if (ran.length === 1) Object.assign(now, { rev: 'second', label: 'Goodbye' });
    return facts;
  };
  assert.equal(await label('thing--one'), 'Goodbye');
  assert.deepEqual(ran, ['thing--one', 'thing--one']);
  assert.equal((await state.api.story('thing--one'))!.rev, 'second');
});
