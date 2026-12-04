// The API as one app, in Node: the core's endpoints and those of every addon, under one root. It
// runs in the process of the dev server or of the build, as the modules it is, and is no part of
// what the manager is linked from: the manager's server render asks it through `request`, in the
// same process, and the browser asks it over HTTP.
import fs from 'node:fs/promises';

import { Hono, type Context } from 'hono';
import { generateSpecs, type OpenAPIDocument } from 'hono-openapi';
import { csrf } from 'hono/csrf';
import { HTTPException } from 'hono/http-exception';
import { routePath } from 'hono/route';
import {
  defaultExtensionMap,
  defaultPlugin,
  isSSGContext,
  toSSG,
  X_HONO_DISABLE_SSG_HEADER_KEY,
} from 'hono/ssg';

import type { ServerApi } from '../shared/server-api.ts';
import { core, type Env } from './api.ts';
import { asksForText, blocks, jsonAsText } from './text.ts';

/** An operation of the catalog: what a tool is. */
type Operation = { summary?: string; description?: string; requestBody?: unknown };
/** The catalog: the OpenAPI document of every route that has a summary, at its address (`/api/story/{storyId}.json`). */
export type Catalog = Omit<OpenAPIDocument, 'paths'> & {
  paths: Record<string, Record<string, Operation>>;
};

/** `/api/story/:storyId` as OpenAPI writes it, `/api/story/{storyId}`. */
const openApiPath = (routePath: string) => routePath.replace(/:(\w+)/g, '{$1}');
/** The parameters of a path, in either way of writing it. */
const parametersOf = (path: string) => [...path.matchAll(/[:{](\w+)/g)].map((match) => match[1]);
/** An address as a reader asks for it: `story/<storyId>`. */
export const addressOf = (path: string) =>
  path
    .replace(/^\/api\//, '')
    .replace(/\.json$/, '')
    .replace(/\{(\w+)\}/g, '<$1>');
/** The fields of a body, from its JSON Schema. */
const fieldsOf = (operation: Operation) =>
  Object.keys(
    (operation.requestBody as { content?: Record<string, { schema?: { properties?: object } }> })
      ?.content?.['application/json']?.schema?.properties ?? {},
  );

/** Where the catalog is. */
const CATALOG = '/api/openapi';

/** What a reader of the catalog is told first. */
const INTRO = `Turbobook shows the components of this project and their stories, runs them as tests, and says what they found. Every address below answers as text for a reader, and as JSON at the same address with \`.json\`.`;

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
  // An address ends in `.json`, or in `.md` for its text, in dev and as a file. The routes do not say so.
  const app = new Hono<Env>({
    getPath: (request) => new URL(request.url).pathname.replace(/\.(json|md)$/, ''),
  })
    // A write is for a page of this server. A form on any other site cannot ask for one.
    .use(csrf())
    .use(async (c, next) => {
      c.set('turbobook', turbobook(c.req.path.slice('/api/'.length)));
      await next();
    })
    // An answer asked for as text: the route's own (`text`), or its JSON. Then the other tools for
    // the same story (or component, or page): an addon's address is found from every story that way.
    .use(async (c, next) => {
      await next();
      if (!asksForText(c.req.raw) || !c.res.headers.get('content-type')?.includes('json')) return;
      const route = openApiPath(routePath(c, -1));
      const tools = (await catalog(c)).paths;
      const here = tools[`${route}.json`]?.[c.req.method.toLowerCase()];
      // A static build writes the text of a tool and of the catalog, and of nothing else.
      if (isSSGContext(c) && !here && route !== CATALOG)
        return void (c.res = new Response(null, {
          status: 404,
          headers: { [X_HONO_DISABLE_SSG_HEADER_KEY]: 'true' },
        }));
      const text =
        c.res.ok && c.get('text') ? await c.get('text')!() : jsonAsText(await c.res.clone().json());
      const params = c.req.param() as Record<string, string>;
      const names = parametersOf(route).sort().join();
      const also = Object.entries(tools).flatMap(([path, operations]) =>
        names &&
        path !== `${route}.json` &&
        operations.get &&
        parametersOf(path).sort().join() === names
          ? [
              `- \`${addressOf(path).replace(/<(\w+)>/g, (_, name: string) => params[name] ?? `<${name}>`)}\`: ${operations.get.summary}`,
            ]
          : [],
      );
      const footer =
        c.res.ok &&
        also.length > 0 &&
        `Also for this ${names.replace(/Id$/, '')}:\n${also.join('\n')}`;
      c.res = new Response(blocks(text, footer) + '\n', {
        status: c.res.status,
        headers: { 'content-type': 'text/markdown; charset=utf-8' },
      });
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

  /** Per kind of answer, a static build's or a live one: what a static build does not have is not in its catalog. */
  const catalogs = new Map<boolean, Promise<Catalog>>();
  const catalog = (c: Context) => {
    const frozen = isSSGContext(c);
    if (!catalogs.has(frozen)) {
      const made = generateSpecs(
        app,
        { documentation: { info: { title: 'Turbobook', version: '0', description: INTRO } } },
        c,
      ).then((document) => {
        const paths: Catalog['paths'] = {};
        for (const [path, operations] of Object.entries(document.paths ?? {})) {
          // A static build has no writes: they need a server that stays.
          const tools = Object.entries(operations as Record<string, Operation>).filter(
            ([method, operation]) => operation.summary && !(frozen && method !== 'get'),
          );
          if (tools.length > 0) paths[`${path}.json`] = Object.fromEntries(tools);
        }
        return { ...document, paths } as Catalog;
      });
      catalogs.set(frozen, made);
    }
    return catalogs.get(frozen)!;
  };

  /** The catalog: every tool, as OpenAPI. As text it is where a reader starts. */
  app.get(CATALOG, async (c) => {
    const document = await catalog(c);
    const live = c.var.turbobook.live;
    c.set('text', () =>
      blocks(
        '# Turbobook',
        INTRO,
        live
          ? 'Stories can be run here: what a run finds is kept for each story as its source is then, and is shown until the source changes.'
          : 'This is a static build: what its runs found is as the build left it, and nothing runs.',
        '## What you can ask',
        Object.entries(document.paths)
          .flatMap(([path, operations]) =>
            Object.entries(operations).map(([method, operation]) => {
              const fields = fieldsOf(operation).map((field) => `${field}=…`);
              const call = [addressOf(path), ...fields].join(' ');
              return `- \`${call}\`${method === 'post' ? ' (a write)' : ''}: ${operation.summary}${operation.description ? `. ${operation.description}` : ''}`;
            }),
          )
          .join('\n'),
        'A write takes its fields as `key=value`; a value is JSON when it reads as JSON, and a field that is a list takes one value or several.',
      ),
    );
    return c.json(document);
  });

  return {
    /** An answer for a path from the root (`/api/story/<id>.json`), without a request over the network. */
    request: (path: string, init?: RequestInit) => app.request(path, init),
    /** The same for a request that came in. */
    fetch: (request: Request) => app.fetch(request),
    /** A static build: every `GET` of the API, for every id its route says there is, as a file under `<dir>/api`. Resolves to the files. */
    async freeze(dir: string) {
      const extensionMap = {
        ...defaultExtensionMap,
        'application/json': 'json',
        'text/markdown': 'md',
      };
      const result = await toSSG(app, fs, { dir, concurrency: 16, extensionMap });
      if (!result.success) throw result.error;
      // And the text of every tool next to it, at the same address with `.md`.
      const text = await toSSG(app, fs, {
        dir,
        concurrency: 16,
        extensionMap,
        // Hono's own plugin first, which writes only an answer of 200: `plugins` takes its place.
        plugins: [
          defaultPlugin(),
          {
            beforeRequestHook: (request) =>
              new Request(request, { headers: { accept: 'text/markdown' } }),
          },
        ],
      });
      if (!text.success) throw text.error;
      return [...result.files, ...text.files];
    },
  };
}

export type App = ReturnType<typeof createApp>;
