// The server's side of the manager's data: a JSON API. An endpoint is a route of a Hono app, and
// its path is its address: `<base>/api/story/<id>.json`, for the manager, for curl and for an
// agent, from the dev server and as a file of a static build.
//
// An addon's server file imports this as `turbobook/server` and exports its own app. The core's own
// endpoints are at the end.
import { Hono } from 'hono';
import { ssgParams } from 'hono/ssg';

import { isInline, type FactFields } from '../shared/contracts.ts';
import type { ServerApi } from '../shared/server-api.ts';

export { ssgParams } from 'hono/ssg';
export type { ServerApi };
export { INLINE_TAG, isInline } from '../shared/contracts.ts';
export type { ComponentMeta } from '../shared/contracts.ts';
export type { BlockProp, DocsEntry, DocsPart, Entry, ImportRef, Prop, StoryEntry } from '../shared/server-api.ts';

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
export const everyStory = ssgParams<Env>(async (c) => [...(await c.var.turbobook.index()).entries.values()].filter((entry) => entry.type === 'story' && !isInline(entry)).map((story) => ({ storyId: story.id })));

/** The same for `:docsId` and every docs page. */
export const everyDocsPage = ssgParams<Env>(async (c) => [...(await c.var.turbobook.index()).entries.values()].filter((entry) => entry.type === 'docs').map((page) => ({ docsId: page.id })));

/** What an endpoint answers when it has nothing: the manager shows the message where the answer would be. */
export const missing = (message: string) => ({ message });

export const core = createApi()
  /** Every row of the sidebar, in reading order. (Not `/index`: the typed client reads that name as the folder itself.) */
  .get('/sidebar', async (c) => c.json((await c.var.turbobook.index()).rows))
  /** The status of every story that has one. */
  .get('/statuses', async (c) => c.json(await c.var.turbobook.statuses()))
  /** What is declared in Node: the toolbar's tools and the globals a story starts with. */
  .get('/declared', async (c) => c.json(await c.var.turbobook.declared()))
  /**
   * A story: its entry in the index, its revision, and what its last run reported about itself:
   * how it was composed (`prepared`), and the status and count of every fact that has one (`facts`).
   * Not where its files are on this machine: an answer is also a file of a static build, for anyone to read.
   */
  .get('/story/:storyId', everyStory, async (c) => {
    const story = await c.var.turbobook.story(c.req.param('storyId'));
    if (!story) return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
    const { id, title, name, exportName, importPath, componentId, tags, description, rev, page, prepared, status, reports } = story;
    // What a tab shows of a fact, for every fact that says it (`FactFields`). The facts themselves are their panels' to ask for.
    const facts: Record<string, FactFields> = {};
    for (const [kind, { value }] of Object.entries(reports)) {
      const { status, count } = (typeof value === 'object' && value !== null ? value : {}) as FactFields;
      if (status !== undefined || count !== undefined) facts[kind] = { status, count };
    }
    return c.json({ id, title, name, exportName, importPath, componentId, tags, description, rev, page, prepared, status, facts });
  });

export type Core = typeof core;
