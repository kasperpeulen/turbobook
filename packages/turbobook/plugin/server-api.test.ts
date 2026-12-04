// The server's api over a small project, with a stand-in for what runs a story: what a story
// reports is served for the revision its run saw, and for no other. A read never starts a run.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { test } from 'vitest';

import type { ChangeKey, ChangeSignal, Json } from '../src/shared/contracts.ts';
import { createServerApi } from './server-api.ts';
import { createSignal } from './signal.ts';
import type { Fact, Runner } from './tests.ts';

/** What Node declares: here one tool of an addon. */

function start() {
  const root = mkdtempSync(path.join(tmpdir(), 'turbobook-server-api-'));
  mkdirSync(path.join(root, 'src'));
  writeFileSync(
    path.join(root, 'src/Thing.stories.tsx'),
    `const meta = preview.meta({ title: 'Thing' });\nexport const One = meta.story({});\nexport const Two = meta.story({});\n`,
  );
  // What the project is at: its revision, and what a run of each story reports.
  const now = {
    rev: 'first',
    label: 'Hello',
    fails: [] as string[],
    silent: [] as string[],
    extra: (_id: string): Fact[] => [],
  };
  const ran: string[] = [];
  const facts = (id: string): Fact[] => [
    {
      kind: 'core/prepared',
      scope: 'story',
      value: {
        name: id,
        args: { label: now.label },
        argTypes: {},
        parameters: {},
        tags: [],
        globals: {},
        hasPlay: false,
      },
    },
    {
      kind: 'core/render',
      scope: 'story',
      value: now.fails.includes(id)
        ? { phase: 'failed', status: 'error', error: { message: 'It broke.' } }
        : { phase: 'played' },
    },
    ...now.extra(id),
  ];
  /** One story's run: a story that is silent did not come up, and reports nothing. */
  const runner = {
    one: async (id: string) => (ran.push(id), now.silent.includes(id) ? [] : facts(id)),
  };
  const run: Runner = async (storyIds, { signal, reported }) => {
    for (const id of storyIds) if (!signal.aborted) reported(id, await runner.one(id));
  };
  const signal = createSignal();
  const bumped: string[] = [];
  const bump = signal.bump;
  signal.bump = (key) => (bumped.push(key), bump(key));
  const state = createServerApi({
    root,
    base: '/turbobook',
    stories: ['src/**/*.stories.tsx'],
    previewFile: path.join(root, '.turbobook/preview.tsx'),
    resolve: async () => undefined,
    rev: async () => now.rev,
    signal,
    run,
    live: true,
  });
  const label = async (id: string) =>
    ((await state.api.story(id))?.prepared?.args as Record<string, Json> | undefined)?.label;
  return { root, state, runner, now, ran, bumped, label, signal };
}

/** Someone asks for a run of every story, and waits until it is over. */
const runAll = async (state: Pick<ReturnType<typeof createServerApi>, 'api' | 'idle'>) => {
  await state.api.run();
  await state.idle();
};

/** The addresses the change signal names for a key: what a manager that connects now hears after the key changed. */
function named(signal: ReturnType<typeof createSignal>, key: ChangeKey) {
  signal.bump(key);
  let sent = '';
  signal.connect(
    {
      headers: {},
      url: `/_events?after=${signal.epoch}:${signal.at() - 1}`,
      on() {},
    } as unknown as IncomingMessage,
    { writeHead() {}, write: (chunk: string) => void (sent += chunk) } as unknown as ServerResponse,
  );
  return (JSON.parse(/data: (.*)/.exec(sent)![1]) as ChangeSignal).paths;
}

test('the project’s tools are read from its preview file, without a run, and asked for again when that file changes', async () => {
  const { root, state, ran, signal, bumped } = start();
  mkdirSync(path.join(root, '.turbobook'));
  writeFileSync(
    path.join(root, '.turbobook/preview.tsx'),
    `export default definePreview({ globalTypes: { theme: { toolbar: { title: 'Theme', items: ['light', 'dark'] } } }, initialGlobals: { theme: 'light' } });\n`,
  );
  const { tools, initialGlobals } = await state.answering('tools').tools();
  assert.deepEqual(
    [tools, initialGlobals],
    [
      [
        {
          name: 'theme',
          reader: 'story',
          title: 'Theme',
          items: [
            { value: 'light', title: 'light' },
            { value: 'dark', title: 'dark' },
          ],
        },
      ],
      { theme: 'light' },
    ],
  );
  assert.deepEqual([ran, bumped], [[], []]);
  assert.deepEqual(named(signal, 'project'), ['tools']);
  for (const key of ['index', 'statuses'] as const) assert.deepEqual(named(signal, key), []);
});

test('a story is served with what its run reported, and reading it runs nothing', async () => {
  const { state, ran, label } = start();
  assert.equal(await label('thing--one'), undefined);
  await state.api.run({ storyIds: ['thing--one'] });
  await state.idle();
  assert.equal(await label('thing--one'), 'Hello');
  assert.equal(await label('thing--one'), 'Hello');
  assert.deepEqual(ran, ['thing--one']);
  const story = (await state.api.story('thing--one'))!;
  assert.equal(story.rev, 'first');
  assert.equal(story.page, '/turbobook/preview/thing--one/');
  assert.deepEqual(Object.keys(story.reports).sort(), ['core/prepared', 'core/render']);
  assert.equal(await state.api.story('no--such-story'), undefined);
});

test('a report of another revision is not served, and a read does not run the story again', async () => {
  const { state, now, ran, label } = start();
  await runAll(state);
  assert.equal(await label('thing--one'), 'Hello');
  Object.assign(now, { rev: 'second', label: 'Goodbye' });
  assert.equal(await label('thing--one'), undefined);
  assert.deepEqual(ran.sort(), ['thing--one', 'thing--two']);
});

test('without anything to run a story with, a story is served without what it would report', async () => {
  const { root } = start();
  const bare = createServerApi({
    root,
    base: '',
    stories: ['src/**/*.stories.tsx'],
    previewFile: path.join(root, '.turbobook/preview.tsx'),
    resolve: async () => undefined,
    rev: async () => 'first',
    signal: createSignal(),
    live: true,
  });
  const story = (await bare.api.story('thing--one'))!;
  assert.equal(story.prepared, undefined);
  assert.deepEqual(story.reports, {});
  assert.deepEqual(await bare.api.tools(), { tools: [], initialGlobals: {}, problems: [] });
});

test('nothing runs until someone asks, and a run someone asked for runs every story again, whatever is kept', async () => {
  const { state, now, ran } = start();
  now.fails.push('thing--two');
  assert.deepEqual(
    [ran, await state.api.tests()],
    [[], { total: 0, done: 0, running: false, watching: false }],
  );
  await runAll(state);
  await runAll(state);
  assert.deepEqual(ran.sort(), ['thing--one', 'thing--one', 'thing--two', 'thing--two']);
  const run = await state.api.tests();
  assert.deepEqual(
    [run.total, run.done, run.running, typeof run.ms, run.error],
    [2, 2, false, 'number', undefined],
  );
  assert.deepEqual(await state.api.statuses(), { 'thing--two': 'error' });
  assert.equal((await state.api.story('thing--two'))!.status, 'error');
});

test('an answer that read a file as text is told when that file changes, and not for another file', async () => {
  const { root, state, bumped, signal } = start();
  const file = path.join(root, 'src/README.md');
  writeFileSync(file, '# One');
  assert.equal(await state.answering('docs/notes').text(file), '# One');
  await state.changed([path.join(root, 'src/Other.md')], () => false);
  assert.ok(!bumped.includes(`file:${file}`));
  await state.changed([file], () => false);
  assert.ok(bumped.includes(`file:${file}`));
  // The answer that read it is the one a change of the file names.
  assert.deepEqual(named(signal, `file:${file}`), ['docs/notes']);
});

test('a story that is no test keeps the facts of its run and has no status, as in Storybook', async () => {
  const { root, state, now } = start();
  writeFileSync(
    path.join(root, 'src/Fixture.stories.tsx'),
    `const meta = preview.meta({ title: 'Fixture' });\nexport const Fails = meta.story({ tags: ['!test'] });\n`,
  );
  now.fails.push('fixture--fails', 'thing--two');
  await state.api.run({ storyIds: ['fixture--fails', 'thing--two'] });
  await state.idle();
  const story = (await state.api.story('fixture--fails'))!;
  assert.deepEqual(
    [
      story.status,
      (story.reports['core/render']?.value as { status?: string } | undefined)?.status,
    ],
    [undefined, 'error'],
  );
  // What the sidebar marks and the test widget counts, and what its lines say: the same stories.
  assert.deepEqual(await state.api.statuses(), { 'thing--two': 'error' });
  assert.deepEqual(await state.api.found(), {
    'core/render': { status: 'error', count: 1, storyId: 'thing--two' },
  });
});

test('a run of some stories runs those, and one that is gone has had its run', async () => {
  const { state, ran } = start();
  await state.api.run({ storyIds: ['thing--two', 'no--such-story'] });
  await state.idle();
  assert.deepEqual(ran, ['thing--two']);
  assert.deepEqual([(await state.api.tests()).total, (await state.api.tests()).done], [2, 2]);
});

test('what the runs found is told per kind of fact: the worst status, how many stories, and the first of them', async () => {
  const { state, now } = start();
  assert.deepEqual(await state.api.found(), {});
  now.fails.push('thing--two');
  now.extra = (id): Fact[] => [
    { kind: 'core/test', scope: 'story', value: { status: 'success', count: 3, steps: [] } },
    {
      kind: 'a11y/result',
      scope: 'story',
      value: {
        status: id === 'thing--one' ? 'warning' : 'success',
        count: id === 'thing--one' ? 2 : 0,
      },
    },
  ];
  await runAll(state);
  assert.deepEqual(await state.api.found(), {
    'core/render': { status: 'error', count: 1, storyId: 'thing--two' },
    'core/test': { status: 'success', count: 0, storyId: 'thing--one' },
    'a11y/result': { status: 'warning', count: 1, storyId: 'thing--one' },
  });
});

test('a run replaces everything kept of a story: a fact the run before reported and this one did not is gone', async () => {
  const { state, now, bumped } = start();
  now.extra = () => [
    { kind: 'a11y/result', scope: 'story', value: { status: 'warning', count: 1 } },
  ];
  await runAll(state);
  assert.deepEqual(Object.keys((await state.api.story('thing--one'))!.reports).sort(), [
    'a11y/result',
    'core/prepared',
    'core/render',
  ]);
  // The check does not report any more, say because the story's parameters switched it off.
  now.extra = () => [];
  bumped.length = 0;
  await runAll(state);
  assert.deepEqual(Object.keys((await state.api.story('thing--one'))!.reports).sort(), [
    'core/prepared',
    'core/render',
  ]);
  assert.deepEqual([await state.api.statuses(), await state.api.found()], [{}, {}]);
});

test('a run is told of with its own key, and when it is over the statuses are told with it, not a moment later', async () => {
  const { state, now, signal, bumped } = start();
  now.fails.push('thing--two');
  await state.answering('tests').tests();
  await state.answering('found').found();
  await runAll(state);
  // The last word of the run comes after the statuses it changed.
  assert.deepEqual(bumped.filter((key) => key === 'tests' || key === 'statuses').slice(-2), [
    'statuses',
    'tests',
  ]);
  assert.deepEqual([named(signal, 'tests'), named(signal, 'statuses')], [['tests'], ['found']]);
});

test('the status of a fact that changes is told, also when the worst status of its story stays what it was', async () => {
  const { state, now, bumped } = start();
  now.fails.push('thing--one');
  now.extra = () => [
    { kind: 'a11y/result', scope: 'story', value: { status: 'success', count: 0 } },
  ];
  await runAll(state);
  bumped.length = 0;
  now.extra = () => [
    { kind: 'a11y/result', scope: 'story', value: { status: 'warning', count: 1 } },
  ];
  await runAll(state);
  assert.ok(bumped.includes('statuses'));
  assert.equal((await state.api.found())['a11y/result'].status, 'warning');
});

test('without anything to run a story with, a run says why it ran nothing', async () => {
  const { root } = start();
  const bare = createServerApi({
    root,
    base: '',
    stories: ['src/**/*.stories.tsx'],
    previewFile: path.join(root, '.turbobook/preview.tsx'),
    resolve: async () => undefined,
    rev: async () => 'first',
    signal: createSignal(),
    live: true,
  });
  await runAll(bare);
  const run = await bare.api.tests();
  assert.deepEqual(
    [run.total, run.done, run.running, run.error],
    [0, 0, false, 'There is nothing to run the stories with.'],
  );
});

test('watch mode: a change asks for a run of the stories it reached, and without it a change runs nothing', async () => {
  const { root, state, ran } = start();
  const change = () =>
    state.changed([path.join(root, 'src/other.css')], (story) => story?.id === 'thing--two');
  await change();
  await delay(1100);
  assert.deepEqual(ran, []);
  state.api.watch(true);
  await change();
  await delay(1100);
  await state.idle();
  assert.deepEqual(ran, ['thing--two']);
  assert.deepEqual([(await state.api.tests()).watching, (await state.api.tests()).done], [true, 1]);
});

test('every key that something changed behind is bumped, and no other', async () => {
  const { root, state, now, bumped } = start();
  now.fails.push('thing--two');
  await runAll(state);
  const others = () => bumped.filter((key) => key !== 'tests').sort();
  // The statuses that changed in one round are one change.
  assert.deepEqual(others(), ['statuses', 'story:thing--one', 'story:thing--two']);

  // A file only story Two loads changed.
  bumped.length = 0;
  now.fails.length = 0;
  await state.changed([path.join(root, 'src/other.css')], (story) => story?.id === 'thing--two');
  await delay(1100);
  assert.deepEqual(bumped, ['story:thing--two', 'statuses']);
});

test('the signal names the answers that were computed from a key, by their addresses', async () => {
  const { state, signal } = start();
  await runAll(state);
  await state.answering('story/thing--one').story('thing--one');
  await state.answering('controls/thing--one').story('thing--one');
  await state.answering('sidebar').index();
  assert.deepEqual(named(signal, 'story:thing--one'), ['story/thing--one', 'controls/thing--one']);
  // A story is read from the list, so a change of the list names it too.
  assert.deepEqual(named(signal, 'index'), ['story/thing--one', 'controls/thing--one', 'sidebar']);
  assert.deepEqual(named(signal, 'story:thing--two'), []);
});

test('a story that did not come up is not kept, and a later run that it comes up in is', async () => {
  const { state, now, label } = start();
  now.silent.push('thing--one');
  await runAll(state);
  assert.deepEqual((await state.api.story('thing--one'))!.reports, {});
  // It comes up after all, say because the dev server was still busy the first time.
  now.silent.length = 0;
  await runAll(state);
  assert.equal(await label('thing--one'), 'Hello');
});

test('a run during which the revision changed is not kept: the story runs again', async () => {
  const { state, runner, now, ran, label } = start();
  const one = runner.one;
  // The file is saved while the first run is under way.
  runner.one = async (id) => {
    const facts = await one(id);
    if (ran.length === 1) Object.assign(now, { rev: 'second', label: 'Goodbye' });
    return facts;
  };
  await state.api.run({ storyIds: ['thing--one'] });
  await state.idle();
  assert.equal(await label('thing--one'), 'Goodbye');
  assert.deepEqual(ran, ['thing--one', 'thing--one']);
  assert.equal((await state.api.story('thing--one'))!.rev, 'second');
});

test('a run of a file runs its stories, and its outcome says how each came out against how it was before', async () => {
  const { state, now } = start();
  await runAll(state);
  now.rev = 'second';
  now.fails = ['thing--two'];
  const asked = await state.api.run({ files: ['src/Thing.stories.tsx'] });
  assert.deepEqual(asked, {
    storyIds: ['thing--one', 'thing--two'],
    was: { 'thing--one': 'success', 'thing--two': 'success' },
  });
  const outcome = await state.api.outcome(asked);
  assert.deepEqual(outcome, [
    { id: 'thing--one', status: 'success', was: 'success' },
    {
      id: 'thing--two',
      status: 'error',
      was: 'success',
      error: { kind: 'core/render', message: 'It broke.' },
    },
  ]);
});

test('what changed: the stories whose source changed since their last run, with what that run said', async () => {
  const { state, now } = start();
  now.fails = ['thing--two'];
  assert.deepEqual(await state.api.changed(), { stories: [], never: ['thing--one', 'thing--two'] });
  await runAll(state);
  assert.deepEqual(await state.api.changed(), { stories: [], never: [] });
  now.rev = 'second';
  assert.deepEqual(await state.api.changed(), {
    stories: [
      { id: 'thing--one', was: 'success' },
      { id: 'thing--two', was: 'error' },
    ],
    never: [],
  });
});
