// The API as one app, in Node: the core's endpoints and those of every addon, under one root. It
// runs in the process of the dev server or of the build, as the modules it is, and is no part of
// what the manager is linked from: the manager's server render asks it through `request`, in the
// same process, and the browser asks it over HTTP.
import fs from 'node:fs/promises';

import { Hono } from 'hono';
import { csrf } from 'hono/csrf';
import { HTTPException } from 'hono/http-exception';
import { defaultExtensionMap, toSSG } from 'hono/ssg';

import type { ServerApi } from '../shared/server-api.ts';
import { core, type Env } from './api.ts';

/** The first part of a path of the API: `/story/:storyId` is the core's `story`. */
const first = (routePath: string) => routePath.split('/')[1] ?? '';

/** The first parts of the addresses the core answers at. No addon may be named like one of them. */
export const CORE_ADDRESSES = new Set(core.routes.map((route) => first(route.path)));

/**
 * `apis`: the app of every addon that has endpoints, with its name. Every path of an addon's app
 * starts with its name, so no two addons answer at the same address, and none where the core does.
 * `turbobook`: Turbobook's data, for the answer at one address (`story/example-button--primary`).
 */
export function createApp(
  apis: { name: string; app: Hono<any, any, any> }[],
  turbobook: (path: string) => ServerApi,
) {
  // An address ends in `.json`, in dev and as a file. The routes do not say so.
  const app = new Hono<Env>({
    getPath: (request) => new URL(request.url).pathname.replace(/\.json$/, ''),
  })
    // A write is for a page of this server. A form on any other site cannot ask for one.
    .use(csrf())
    .use(async (c, next) => {
      c.set('turbobook', turbobook(c.req.path.slice('/api/'.length)));
      await next();
    })
    .onError((error, c) =>
      error instanceof HTTPException
        ? c.json(
            {
              message: error.message || 'A write is a POST with JSON, from a page of this server.',
            },
            error.status,
          )
        : c.json({ message: error.message }, 500),
    )
    .notFound((c) => c.json({ message: `There is no answer at ${c.req.path}.` }, 404));
  app.route('/api', core);
  for (const { name, app: api } of apis) {
    const astray = api.routes.find((route) => first(route.path) !== name);
    if (astray)
      throw new Error(
        `The addon "${name}" answers at "api${astray.path}". An addon's addresses start with its name: "api/${name}/…".`,
      );
    app.route('/api', api);
  }

  return {
    /** An answer for a path from the root (`/api/story/<id>.json`), without a request over the network. */
    request: (path: string, init?: RequestInit) => app.request(path, init),
    /** The same for a request that came in. */
    fetch: (request: Request) => app.fetch(request),
    /** A static build: every `GET` of the API, for every id its route says there is, as a file under `<dir>/api`. Resolves to the files. */
    async freeze(dir: string) {
      const result = await toSSG(app, fs, {
        dir,
        concurrency: 16,
        extensionMap: { ...defaultExtensionMap, 'application/json': 'json' },
      });
      if (!result.success) throw result.error;
      return result.files;
    },
  };
}

export type App = ReturnType<typeof createApp>;
