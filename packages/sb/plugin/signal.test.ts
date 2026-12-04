import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { test } from 'node:test';

import type { ChangeSignal } from '../src/shared/contracts.ts';
import { createSignal } from './signal.ts';

/** A manager's connection: what it was sent, as the events it would see. */
function connect(signal: ReturnType<typeof createSignal>, lastEventId?: string) {
  const request = Object.assign(new EventEmitter(), { headers: lastEventId ? { 'last-event-id': lastEventId } : {} });
  let sent = '';
  signal.connect(request as unknown as IncomingMessage, { writeHead() {}, write: (chunk: string) => void (sent += chunk), end() {} } as unknown as ServerResponse);
  return {
    events: () => [...sent.matchAll(/id: (.*)\ndata: (.*)\n\n/g)].map(([, id, data]) => ({ id, ...(JSON.parse(data) as ChangeSignal) })),
    drop: () => request.emit('close'),
  };
}
const keys = (events: ChangeSignal[]) => events.map((event) => `${event.key}@${event.version}`);

test('a key counts up from one, and every open manager hears it', () => {
  const signal = createSignal();
  const [a, b] = [connect(signal), connect(signal)];
  signal.bump('story:a--b');
  signal.bump('story:a--b');
  signal.bump('index');
  assert.deepEqual(keys(a.events()), ['link@0', 'story:a--b@1', 'story:a--b@2', 'index@1']);
  assert.deepEqual(a.events(), b.events());
  assert.equal(signal.version('story:a--b'), 2);
  assert.equal(signal.version('project'), 0);
  assert.ok(a.events().every((event) => event.epoch === signal.epoch));
});

test('a manager that connects for the first time gets the version of every key that changed', () => {
  const signal = createSignal();
  signal.bump('index');
  signal.bump('story:a--b');
  signal.bump('index');
  assert.deepEqual(keys(connect(signal).events()), ['link@0', 'story:a--b@1', 'index@2']);
});

test('a manager that lost its connection gets what it missed, and only that', () => {
  const signal = createSignal();
  const first = connect(signal);
  signal.bump('index');
  const seen = first.events().at(-1)!.id;
  first.drop();
  signal.bump('story:a--b');
  signal.bump('project');
  assert.deepEqual(keys(connect(signal, seen).events()), ['story:a--b@1', 'project@1']);
});

test('a manager of an earlier server gets everything, under the new epoch', () => {
  const earlier = createSignal();
  earlier.bump('index');
  const seen = connect(earlier).events().at(-1)!.id;
  const signal = createSignal();
  signal.bump('project');
  const events = connect(signal, seen).events();
  assert.deepEqual(keys(events), ['link@0', 'project@1']);
  assert.notEqual(events[0].epoch, earlier.epoch);
});

test('a key of a kind nobody has thought of yet is a key like any other', () => {
  const signal = createSignal();
  // @ts-expect-error Not in the contracts' list of keys.
  signal.bump('status:a--b');
  assert.deepEqual(keys(connect(signal).events()), ['link@0', 'status:a--b@1']);
});
