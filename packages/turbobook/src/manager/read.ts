// How the manager reads the server's API. The client is Hono's own, typed by the routes of an app:
// a wrong address or a wrong field of an answer does not compile. A read is that client's call as
// TanStack Query options, so a route's loader and a component ask for the same thing in the same
// words, and the answer is fetched once.
import { queryOptions, type QueryFunction } from '@tanstack/react-query';
import { notFound } from '@tanstack/react-router';
import type { Hono } from 'hono';
import type { InferResponseType } from 'hono/client';
import type { JSONValue } from 'hono/utils/types';

import type { Core } from '../server/api.ts';
import { client, type Send } from '../shared/client.ts';
import type { Json } from '../shared/contracts.ts';
import type { Page } from './context.tsx';

/** The browser fetches from where the manager is served. The address is the same in dev and as a file of a static build. */
let send: Send = (path, init) => fetch(window.__turbobook.basename + path, init);

/** The server answers itself, in the same process: a page render asks without a request. */
export const answerWith = (answer: Send) => void (send = answer);

/**
 * The typed client of an API: of the core's without an argument, of an addon's own with
 * `api<typeof app>()`, where `app` is what the addon's server file exports.
 */
export const api = <App extends Hono<any, any, any> = Core>() =>
  client<App>((path, init) => send(path, init));

type Endpoint = { $get: (args: any) => Promise<Response>; $url: (args?: any) => URL };

/**
 * Hono types an answer as it is after JSON, and where a field can hold any JSON it says so in its
 * own words. This says it in the contracts' words (`Json`), so an answer fits the types it came from.
 */
type Answer<T> = [JSONValue] extends [T]
  ? Json
  : T extends object
    ? { [K in keyof T]: Answer<T[K]> }
    : T;

/**
 * The answer of a `GET` endpoint, as TanStack Query options: for `queryClient.query(…)` in a
 * loader and `useSuspenseQuery(…)` in a component. Its key is its address, as the change signal
 * names it: `['story', 'example-button--primary']`.
 */
export const read = <E extends Endpoint>(endpoint: E, ...args: Parameters<E['$get']>) =>
  queryOptions({
    queryKey: endpoint.$url(args[0]).pathname.slice('/api/'.length).split('/'),
    queryFn: () => ask(endpoint, ...args),
  });

/**
 * Asks an endpoint, past the cache. An answer that is not there or failed says why, in `message`.
 * A file server has no such words, so a file that is not there is named by its address.
 */
export async function ask<E extends Endpoint>(
  endpoint: E,
  ...args: Parameters<E['$get']>
): Promise<Answer<InferResponseType<E['$get'], 200>>> {
  const response = await endpoint.$get(args[0]);
  if (response.ok) return response.json();
  const address = `${endpoint.$url(args[0]).pathname.slice(1)}.json`;
  const fallback =
    response.status === 404
      ? `There is no answer at ${address}.`
      : `The server answered ${response.status} at ${address}.`;
  const { message = fallback } = await response.json().catch(() => ({}));
  // Nothing at this address is not a failure: the route shows the server's words where its page would be.
  throw response.status === 404 ? notFound({ data: message }) : new Error(message);
}

/** The address of a read, as the change signal names it. */
export const pathOf = (queryKey: readonly unknown[]) => queryKey.join('/');

/** The core's own answers. */
const core = api();
export const sidebarRows = read(core.sidebar);
export const statuses = read(core.statuses);
/**
 * The two answers a page of a static build does not carry: every row of the sidebar, and every
 * status. They grow with the number of stories, and each is a file of the build already, so a page
 * has them once: drawn in its HTML. The browser fetches them next to its scripts, and draws the same
 * rows from them when the page comes to life. A page of a dev server carries them all the same:
 * there they can change between the page and a request for them (a run ends), and a page comes to
 * life from what it was drawn from.
 */
export const fetchedByTheBrowser = ({ live }: Pick<Page, 'live'>): Fetched[] =>
  live ? [] : [sidebarRows, statuses];
type Fetched = { queryKey: string[]; queryFn?: QueryFunction<unknown, string[], never> };
export const found = read(core.found);
export const tests = read(core.tests);
export const projectTools = read(core.tools);
export const story = (storyId: string) => read(core.story[':storyId'], { param: { storyId } });
