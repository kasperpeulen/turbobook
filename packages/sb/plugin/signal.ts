// The change signal: how an open manager hears that an answer it holds is no longer the newest.
// Every key has a version that counts up. An answer says which versions it was computed from
// (`Answer.keys`), so a manager asks again only for what a signal overtook.
//
// It is server-sent events on `<base>/_events`. Each event's id is its place in the order of all
// signals, so a manager whose connection dropped gets what it missed and nothing else: the browser
// sends the last id it saw when it connects again.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import type { ChangeKey, ChangeSignal } from '../src/shared/contracts.ts';

export type Signal = ReturnType<typeof createSignal>;

export function createSignal() {
  /** One per server start. Versions of an earlier server mean nothing to this one. */
  const epoch = randomUUID().slice(0, 8);
  // `link` is there from the start, so a manager hears the epoch as soon as it connects.
  const keys = new Map<ChangeKey, { version: number; at: number }>([['link', { version: 0, at: 0 }]]);
  const listeners = new Set<ServerResponse>();
  let count = 0;

  const event = (key: ChangeKey, { version, at }: { version: number; at: number }) =>
    `id: ${epoch}:${at}\ndata: ${JSON.stringify({ epoch, key, version } satisfies ChangeSignal)}\n\n`;

  return {
    epoch,
    version: (key: ChangeKey) => keys.get(key)?.version ?? 0,

    /** Something behind this key changed. Every open manager hears it. */
    bump(key: ChangeKey) {
      const state = { version: (keys.get(key)?.version ?? 0) + 1, at: ++count };
      // Taken out and put back, so the keys stay in the order they last changed in.
      keys.delete(key);
      keys.set(key, state);
      for (const listener of listeners) listener.write(event(key, state));
    },

    /** `GET <base>/_events`. */
    connect(request: IncomingMessage, response: ServerResponse) {
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      response.write('retry: 1000\n\n');
      // After a drop: the keys that changed since the last event this manager saw. A page that
      // connects for the first time, or after the server restarted, gets the version of every key
      // that ever changed; it compares them with those of its answers, so what changed between its
      // render and now is not lost.
      const [lastEpoch, lastAt] = String(request.headers['last-event-id'] ?? '').split(':');
      const after = lastEpoch === epoch ? Number(lastAt) : -1;
      for (const [key, state] of keys) if (state.at > after) response.write(event(key, state));
      listeners.add(response);
      request.on('close', () => listeners.delete(response));
    },

    close() {
      for (const listener of listeners) listener.end();
    },
  };
}
