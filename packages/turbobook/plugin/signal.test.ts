import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { test } from 'vitest';

import type { ChangeSignal } from '../src/shared/contracts.ts';
import { createSignal } from './signal.ts';

/** A manager's connection: what it was sent, as the events it would see. `seen` is what it says it has: a page in its URL, a browser that connects again in a header. */
function connect(
  signal: ReturnType<typeof createSignal>,
  seen: { after?: string; lastEventId?: string } = {},
) {
  const request = Object.assign(new EventEmitter(), {
    url: `/_events${seen.after ? `?after=${seen.after}` : ''}`,
    headers: seen.lastEventId ? { 'last-event-id': seen.lastEventId } : {},
  });
  let sent = '';
  signal.connect(
    request as unknown as IncomingMessage,
    {
      writeHead() {},
      write: (chunk: string) => void (sent += chunk),
      end() {},
    } as unknown as ServerResponse,
  );
  return {
    events: () =>
      [...sent.matchAll(/id: (.*)\ndata: (.*)\n\n/g)].map(([, id, data]) => ({
        id,
        ...(JSON.parse(data) as ChangeSignal),
      })),
    drop: () => request.emit('close'),
  };
}
const keys = (events: ChangeSignal[]) => events.map((event) => event.key);
/** A page made now: it has seen every signal so far. */
const page = (signal: ReturnType<typeof createSignal>) => ({
  after: `${signal.epoch}:${signal.at()}`,
});

test('every open manager hears a key that changed, with the answers that were computed from it', () => {
  const signal = createSignal();
  signal.depends('story:a--b', 'story/a--b');
  signal.depends('story:a--b', 'controls/a--b');
  signal.depends('story:a--b', 'story/a--b');
  signal.depends('index', 'sidebar');
  const [a, b] = [connect(signal, page(signal)), connect(signal, page(signal))];
  signal.bump('story:a--b');
  signal.bump('index');
  signal.bump('project');
  assert.deepEqual(
    a.events().map(({ key, paths }) => [key, paths]),
    [
      ['story:a--b', ['story/a--b', 'controls/a--b']],
      ['index', ['sidebar']],
      ['project', []],
    ],
  );
  assert.deepEqual(a.events(), b.events());
  assert.ok(a.events().every((event) => event.epoch === signal.epoch));
});

test('a page hears what changed after it was made, and nothing of before', () => {
  const signal = createSignal();
  signal.bump('index');
  signal.bump('story:a--b');
  const made = page(signal);
  assert.deepEqual(keys(connect(signal, made).events()), []);
  signal.bump('story:c--d');
  signal.bump('index');
  assert.deepEqual(keys(connect(signal, made).events()), ['story:c--d', 'index']);
});

test('a manager that lost its connection gets what it missed, and only that', () => {
  const signal = createSignal();
  const first = connect(signal, page(signal));
  signal.bump('index');
  const seen = first.events().at(-1)!.id;
  first.drop();
  signal.bump('story:a--b');
  signal.bump('project');
  // The browser says the last event it saw. That counts, and not where the page once started.
  assert.deepEqual(keys(connect(signal, { ...page(signal), lastEventId: seen }).events()), [
    'story:a--b',
    'project',
  ]);
});

test('an answer that was asked for after a key changed is named when a manager catches up', () => {
  const signal = createSignal();
  const made = page(signal);
  signal.bump('story:a--b');
  signal.depends('story:a--b', 'story/a--b');
  assert.deepEqual(connect(signal, made).events()[0].paths, ['story/a--b']);
});

test('a manager of an earlier server, or one that says nothing, is told to start again', () => {
  const earlier = createSignal();
  earlier.bump('index');
  const signal = createSignal();
  signal.bump('project');
  for (const seen of [page(earlier), {}]) {
    const events = connect(signal, seen).events();
    assert.deepEqual(keys(events), ['link']);
    assert.equal(events[0].epoch, signal.epoch);
    assert.notEqual(events[0].epoch, earlier.epoch);
  }
});

test('a key of a kind nobody has thought of yet is a key like any other', () => {
  const signal = createSignal();
  const made = page(signal);
  // @ts-expect-error Not in the contracts' list of keys.
  signal.bump('status:a--b');
  assert.deepEqual(keys(connect(signal, made).events()), ['status:a--b']);
});
