// The change signal: how an open manager hears that an answer it holds is no longer the newest.
// The server knows which key every answer was computed from, because an answer says so while it is
// made (`depends`). So a signal names the addresses to ask again, and a manager keeps no record.
//
// It is server-sent events on `<base>/_events`. Each event's id is its place in the order of all
// signals. A page says the place it was made at when it connects (`?after=`), and the browser
// says the last one it saw when it connects again, so a manager gets what it missed and nothing else.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import type { ChangeKey, ChangeSignal } from '../src/shared/contracts.ts';

export type Signal = ReturnType<typeof createSignal>;

export function createSignal() {
  /** One per server start. A place in the order of an earlier server means nothing to this one. */
  const epoch = randomUUID().slice(0, 8);
  /** For every key that changed: its place in the order of all signals. In the order they last changed in. */
  const changed = new Map<ChangeKey, number>();
  /**
   * The addresses whose answers were computed from a key. It is only added to: an address that no
   * longer depends on a key is asked for once too often, and a manager that was away still hears
   * about the answers it holds.
   */
  const answers = new Map<ChangeKey, Set<string>>();
  const listeners = new Set<ServerResponse>();
  let count = 0;

  const event = (key: ChangeKey, at: number) =>
    `id: ${epoch}:${at}\ndata: ${JSON.stringify({ epoch, key, paths: [...(answers.get(key) ?? [])] } satisfies ChangeSignal)}\n\n`;

  return {
    epoch,
    /** How many signals there have been. A page made now has seen all of them. */
    at: () => count,

    /** The answer at this address is computed from what is behind this key. */
    depends(key: ChangeKey, path: string) {
      let paths = answers.get(key);
      if (!paths) answers.set(key, (paths = new Set()));
      paths.add(path);
    },

    /** Something behind this key changed. Every open manager hears it. */
    bump(key: ChangeKey) {
      const at = ++count;
      // Taken out and put back, so the keys stay in the order they last changed in.
      changed.delete(key);
      changed.set(key, at);
      for (const listener of listeners) listener.write(event(key, at));
    },

    /** `GET <base>/_events?after=<epoch>:<place>`. */
    connect(request: IncomingMessage, response: ServerResponse) {
      response.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      });
      response.write('retry: 1000\n\n');
      // What this manager has seen: the browser says it after a drop, the page when it first connects.
      const seen = String(
        request.headers['last-event-id'] ??
          new URL(request.url ?? '', 'http://localhost').searchParams.get('after') ??
          '',
      );
      const [seenEpoch, seenAt] = seen.split(':');
      // A manager of another server holds nothing of this one: it is told to start again.
      if (seenEpoch !== epoch) response.write(event('link', count));
      else for (const [key, at] of changed) if (at > Number(seenAt)) response.write(event(key, at));
      listeners.add(response);
      request.on('close', () => listeners.delete(response));
    },

    close() {
      for (const listener of listeners) listener.end();
    },
  };
}
