// The server's side of the manager's data: a JSON API. An endpoint is a route of a Hono app, and
// its path is its address: `<base>/api/story/<id>.json`, for the manager, for curl and for an
// agent, from the dev server and as a file of a static build.
//
// An addon's endpoints are a module of its own that imports this as `turbobook/server` and exports
// its app; its Node half names that module as `api`. Every app runs in Node (`app.ts`). The core's
// own endpoints are at the end.
import { Hono } from 'hono';
import { ssgParams } from 'hono/ssg';
import { validator } from 'hono/validator';

import { isInline, type FactFields } from '../shared/contracts.ts';
import type { ServerApi } from '../shared/server-api.ts';

export { ssgParams } from 'hono/ssg';
export type { ServerApi };
export type {
  BlockProp,
  DocsEntry,
  DocsPart,
  Entry,
  ImportRef,
  Prop,
  StoryEntry,
} from '../shared/server-api.ts';

/** `c.var.turbobook` is Turbobook's own data: the index, a story with what its last run reported, component meta. */
export type Env = { Variables: { turbobook: ServerApi } };

/**
 * The start of an app. Chain its routes (`createApi().get(…).get(…)`): the type of the chain is
 * what the manager's client reads, so only chained routes are typed there.
 */
export const createApi = () => new Hono<Env>();

/**
 * For a route with `:storyId` in its path: a static build writes its answer for every story that
 * has a page in the manager. An inline story of a docs page has none: its docs page says all of it.
 */
export const everyStory = ssgParams<Env>(async (c) =>
  [...(await c.var.turbobook.index()).entries.values()]
    .filter((entry) => entry.type === 'story' && !isInline(entry))
    .map((story) => ({ storyId: story.id })),
);

/** The same for `:docsId` and every docs page. */
export const everyDocsPage = ssgParams<Env>(async (c) =>
  [...(await c.var.turbobook.index()).entries.values()]
    .filter((entry) => entry.type === 'docs')
    .map((page) => ({ docsId: page.id })),
);

/** What an endpoint answers when it has nothing: the manager shows the message where the answer would be. */
export const missing = (message: string) => ({ message });

export const core = createApi()
  /** Every row of the sidebar, in reading order. (Not `/index`: the typed client reads that name as the folder itself.) */
  .get('/sidebar', async (c) => c.json((await c.var.turbobook.index()).rows))
  /** The status of every story that has one. */
  .get('/statuses', async (c) => c.json(await c.var.turbobook.statuses()))
  /** What the runs the server keeps found, by kind of fact: the worst status, how many stories, and the first of them. */
  .get('/found', async (c) => c.json(await c.var.turbobook.found()))
  /**
   * The run of stories someone asked for. Three writes ask for what only a server that stays can
   * do, and each answers with what `tests` is after it.
   * `run`: a run of these stories, or of every story. It answers at once: `tests` says how far the run is.
   */
  .get('/tests', async (c) => c.json(await c.var.turbobook.tests()))
  .post(
    '/tests/run',
    validator('json', ({ storyIds }: { storyIds?: unknown }, c) => {
      if (storyIds === undefined) return {};
      if (Array.isArray(storyIds) && storyIds.every((id) => typeof id === 'string'))
        return { storyIds: storyIds as string[] };
      return c.json(
        missing('`storyIds` is a list of story ids. Without it every story runs.'),
        400,
      );
    }),
    async (c) => {
      await c.var.turbobook.run(c.req.valid('json').storyIds);
      return c.json(await c.var.turbobook.tests());
    },
  )
  /** Stops the run. It answers when the run is over. */
  .post('/tests/stop', async (c) => {
    await c.var.turbobook.stop();
    return c.json(await c.var.turbobook.tests());
  })
  /** Watch mode, on or off: while it is on, a change to the source asks for a run of the stories it reached. */
  .post(
    '/tests/watch',
    validator('json', ({ watching }: { watching?: unknown }, c) =>
      typeof watching === 'boolean'
        ? { watching }
        : c.json(missing('`watching` is true or false.'), 400),
    ),
    async (c) => {
      c.var.turbobook.watch(c.req.valid('json').watching);
      return c.json(await c.var.turbobook.tests());
    },
  )
  /**
   * The project's own tools, read from its preview file: its `globalTypes` that have a `toolbar`,
   * with their defaults from its `initialGlobals`, and what could not be read there. The core's and
   * the addons' tools are not here: they are in their manager entries.
   */
  .get('/tools', async (c) => c.json(await c.var.turbobook.tools()))
  /**
   * A story: its entry in the index, its revision, and what its last run reported about itself:
   * how it was composed (`prepared`), and the status and count of every fact that has one (`facts`).
   * Not where its files are on this machine: an answer is also a file of a static build, for anyone to read.
   */
  .get('/story/:storyId', everyStory, async (c) => {
    const story = await c.var.turbobook.story(c.req.param('storyId'));
    if (!story) return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
    const {
      id,
      title,
      name,
      exportName,
      importPath,
      componentId,
      tags,
      description,
      rev,
      page,
      prepared,
      status,
      reports,
    } = story;
    // What a tab shows of a fact, for every fact that says it (`FactFields`). The facts themselves are their panels' to ask for.
    const facts: Record<string, FactFields> = {};
    for (const [kind, { value }] of Object.entries(reports)) {
      const { status, count } = (
        typeof value === 'object' && value !== null ? value : {}
      ) as FactFields;
      if (status !== undefined || count !== undefined) facts[kind] = { status, count };
    }
    return c.json({
      id,
      title,
      name,
      exportName,
      importPath,
      componentId,
      tags,
      description,
      rev,
      page,
      prepared,
      status,
      facts,
    });
  });

export type Core = typeof core;
