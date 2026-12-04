// The typed client of the API: Hono's own, typed by the routes of an app, so a wrong address or a
// wrong field of an answer does not compile. The manager and the Node SDK (`turbobook/node`) make it
// the same way; they differ in how a request reaches the server (`send`).
import type { Hono } from 'hono';
import { hc } from 'hono/client';

import type { Core } from '../server/api.ts';

/** Asks for an address from the server's root: `/api/story/<id>.json`. */
export type Send = (path: string, init?: RequestInit) => Response | Promise<Response>;

/**
 * The client of the core's API, or of an addon's own with `client<typeof app>(send)`. Every address
 * ends in `.json`; the routes do not say so.
 */
export const client = <App extends Hono<any, any, any> = Core>(send: Send) =>
  hc<App>('http://turbobook/api', {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => {
      const { pathname, search } = new URL(input instanceof Request ? input.url : input);
      // A file server ignores a query, and so does the key an answer is kept under.
      if (search)
        throw new Error(
          `An address of the API is a path: "${pathname}${search}" has a query. Put what it says in the path.`,
        );
      return send(`${pathname}.json`, init);
    },
  });
