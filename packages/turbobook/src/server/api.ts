// The server's side of the manager's data: a JSON API. An endpoint is a route of a Hono app, and
// its path is its address: `<base>/api/story/<id>.json`, for the manager, for curl and for an
// agent, from the dev server and as a file of a static build. Every address also answers as text
// for a reader (`.md`, see `text.ts`), and a route with a summary (`describeRoute`) is in the
// catalog, `openapi.json`: it is a tool, for the command line and the Node SDK (`turbobook/node`).
//
// An addon's endpoints are a module of its own that imports this as `turbobook/server` and exports
// its app; its Node half names that module as `api`. Every app runs in Node (`app.ts`). The core's
// own endpoints are at the end.
import path from 'node:path';

import { Hono, type Context } from 'hono';
import { describeRoute, validator } from 'hono-openapi';
import { disableSSG, isSSGContext, ssgParams } from 'hono/ssg';
import { z } from 'zod';

import {
  isInline,
  isTest,
  reports,
  type FactFields,
  type RunOutcome,
  type StoryId,
} from '../shared/contracts.ts';
import type { ServerApi, StoryEntry } from '../shared/server-api.ts';
import { blocks, errorText, next, said, short, table } from './text.ts';

export { ssgParams } from 'hono/ssg';
/** For the text of an answer (`c.set('text', …)`): blocks of Markdown, a table, what to ask next, a status and an error as they read. */
export { blocks, errorText, next, said, short, table } from './text.ts';
export { describeRoute } from 'hono-openapi';
export type { ServerApi };
export type {
  BlockProp,
  DocsEntry,
  DocsPart,
  Entry,
  ImportRef,
  Prop,
  StoryCode,
  StoryEntry,
} from '../shared/server-api.ts';
export type { Subcomponent } from '../shared/subcomponents.ts';

/**
 * `c.var.turbobook` is Turbobook's own data: the index, a story with what its last run reported,
 * component meta. A handler sets `text` to say how its answer reads (`text.ts`).
 */
export type Env = {
  Variables: { turbobook: ServerApi; text?: () => string | Promise<string> };
};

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

/** The same for `:componentId` and every component that has a story. */
export const everyComponent = ssgParams<Env>(async (c) =>
  [
    ...new Set(
      [...(await c.var.turbobook.index()).entries.values()].flatMap((entry) =>
        entry.type === 'story' && !isInline(entry) ? [entry.componentId] : [],
      ),
    ),
  ].map((componentId) => ({ componentId })),
);

/**
 * For a route that only a server that stays can answer: a static build has no file for it, and its
 * catalog does not list it. Put it before the route's `describeRoute`.
 */
export const live = disableSSG();
/** `hide` of a `describeRoute` for such a route. */
export const notInStaticBuild = ({ c }: { c?: Context }) => Boolean(c && isSSGContext(c));

/** What an endpoint answers when it has nothing: the manager shows the message where the answer would be. */
export const missing = (message: string) => ({ message });

/** The message of the first thing a body got wrong, as an answer. */
const invalid = (
  result: { success: boolean; error?: readonly { message: string; path?: readonly unknown[] }[] },
  c: Context,
) => {
  if (result.success) return;
  const [first] = result.error ?? [];
  const where = first?.path?.length ? `\`${first.path.join('.')}\`: ` : '';
  return c.json(
    missing(`${where}${first?.message ?? 'The body is not what this address takes.'}`),
    400,
  );
};

/** The stories of the index that have a page, by component, in the order of the index: a story the sidebar leaves out (`!dev`) has its address too. */
const componentsOf = (entries: Iterable<unknown>) =>
  Map.groupBy(
    [...entries].filter(
      (entry): entry is StoryEntry =>
        (entry as StoryEntry).type === 'story' && !isInline(entry as StoryEntry),
    ),
    (story) => story.componentId,
  );

/** The lines of a story file above its first story: its imports and its meta, which a new story starts from. */
const head = (code: string, stories: StoryEntry[]) =>
  code
    .split('\n')
    .slice(0, Math.min(...stories.map((story) => story.line)) - 1)
    .join('\n')
    .trim();

/** How a run of these stories came out, for a reader. */
function outcomeText(stories: RunOutcome[]) {
  const failed = stories.filter((story) => story.status === 'error');
  const broke = failed.filter((story) => story.was && story.was !== 'error');
  const passed = stories.filter((story) => story.status && story.status !== 'error');
  const warned = passed.filter((story) => story.status === 'warning');
  const silent = stories.filter((story) => !story.status);
  const line = (story: RunOutcome) =>
    `- \`${story.id}\`: ${said(story.status)}${story.was && story.was !== story.status ? ` (it ${said(story.was)} before)` : ''}`;
  // A failure in full: what an assertion expected and what it got is in its message.
  const failure = (story: RunOutcome) =>
    `${line(story)}. ${story.error!.kind} says:\n\n${errorText(story.error!)}`;
  return blocks(
    `${passed.length} passed${warned.length > 0 ? ` (${warned.length} with warnings)` : ''}, ${failed.length} failed${broke.length > 0 ? ` (${broke.length} passed before)` : ''}${silent.length > 0 ? `, ${silent.length} did not come up` : ''}.`,
    failed.length > 0 && `Failed:\n\n${failed.map(failure).join('\n\n')}`,
    silent.length > 0 &&
      `Did not come up (its file does not load, or it took too long):\n${silent.map(line).join('\n')}`,
    passed.length > 0 && passed.length <= 20 && `Passed:\n${passed.map(line).join('\n')}`,
    failed.length > 0 &&
      next([
        [`interactions/${failed[0].id}`, 'the steps of its test, and the one that failed'],
        [`story/${failed[0].id}`, 'the story: its file, its args, its code'],
      ]),
  );
}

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
   */
  .get(
    '/tests',
    describeRoute({
      summary: 'The tests: the last run of stories, and the stories that fail',
    }),
    async (c) => {
      const tests = await c.var.turbobook.tests();
      c.set('text', async () => {
        const statuses = await c.var.turbobook.statuses();
        const { entries } = await c.var.turbobook.index();
        // Of the stories that are tests: one tagged `!test` may fail on purpose.
        const test = (id: string) => {
          const entry = entries.get(id);
          return entry?.type === 'story' && isTest(entry);
        };
        const failing = Object.keys(statuses).filter((id) => test(id) && statuses[id] === 'error');
        const warning = Object.keys(statuses).filter(
          (id) => test(id) && statuses[id] === 'warning',
        );
        const stories = [...entries.values()].filter(
          (entry) => entry.type === 'story' && isTest(entry),
        ).length;
        const changed = await c.var.turbobook.changed();
        const notRun = changed.never.length + changed.stories.length;
        const run = tests.running
          ? `A run is under way: ${tests.done} of ${tests.total} stories.`
          : tests.total > 0
            ? `The last run was of ${tests.total} ${tests.total === 1 ? 'story' : 'stories'}${tests.ms !== undefined ? `, in ${(tests.ms / 1000).toFixed(1)} s` : ''}.`
            : 'No run since the server started.';
        return blocks(
          '# Tests',
          [
            run,
            tests.error && `It could not run them: ${tests.error}`,
            tests.watching && 'Watch mode is on: a change runs the stories it reached.',
          ]
            .filter(Boolean)
            .join(' '),
          `Of ${stories} stories that are tests, as their source is now: ${stories - notRun - failing.length - warning.length} passed, ${failing.length} failed, ${warning.length} passed with warnings, ${notRun} not run since their source changed or never.`,
          failing.length > 0 &&
            `Failing:\n${failing
              .slice(0, 30)
              .map((id) => `- \`${id}\``)
              .join('\n')}${failing.length > 30 ? `\n- and ${failing.length - 30} more` : ''}`,
          c.var.turbobook.live &&
            next([
              ['tests/run', 'runs every story that is a test, and answers when it is done'],
              ['tests/run files=<story file>', 'runs the stories of a file'],
              ['changed', 'the stories whose source changed since their last run'],
            ]),
        );
      });
      return c.json(tests);
    },
  )
  /**
   * A run of these stories, of the stories of these files, or of every story that is a test. It
   * answers when the run is over, with how each story came out (`stories`); with `wait: false` at
   * once, and `tests` says how far it is.
   */
  .post(
    '/tests/run',
    describeRoute({
      summary: 'Run stories: by id, by file, or all of them; with pictures if asked',
      description:
        'Answers when the run is over, with how each story came out and the error of one that failed. `wait: false` answers at once.',
    }),
    validator(
      'json',
      z.object({
        storyIds: z.array(z.string(), { error: 'a list of story ids' }).optional(),
        files: z
          .array(z.string(), { error: 'a list of story files, from the root of the project' })
          .optional(),
        pictures: z.boolean().optional(),
        wait: z.boolean().optional(),
      }),
      invalid,
    ),
    async (c) => {
      const { wait = true, ...ask } = c.req.valid('json');
      const { entries } = await c.var.turbobook.index();
      const unknown = (ask.storyIds ?? []).filter((id) => entries.get(id)?.type !== 'story');
      if (unknown.length > 0)
        return c.json(
          missing(
            `There is no story ${unknown.map((id) => `"${id}"`).join(', ')}. \`components\` lists them, and \`component/<id>\` their ids.`,
          ),
          404,
        );
      const asked = await c.var.turbobook.run(ask);
      if (ask.files?.length && asked.storyIds.length === 0)
        return c.json(
          missing(
            `There is no story in ${ask.files.join(', ')}. A file is named from the root of the project: \`src/Button.stories.tsx\`.`,
          ),
          400,
        );
      if (!wait) return c.json(await c.var.turbobook.tests());
      const stories = await c.var.turbobook.outcome(asked);
      const tests = await c.var.turbobook.tests();
      c.set('text', () =>
        blocks(
          `# A run of ${asked.storyIds.length} ${asked.storyIds.length === 1 ? 'story' : 'stories'}`,
          tests.error ? `It could not run them: ${tests.error}` : outcomeText(stories),
          ask.pictures &&
            next(
              stories
                .slice(0, 5)
                .map((story): [string, string] => [`picture/${story.id}`, 'its picture, as a PNG']),
            ),
        ),
      );
      return c.json({ ...tests, stories });
    },
  )
  /** Stops the run. It answers when the run is over. */
  .post(
    '/tests/stop',
    describeRoute({ summary: 'Stop the run: it answers when the run is over' }),
    async (c) => {
      await c.var.turbobook.stop();
      return c.json(await c.var.turbobook.tests());
    },
  )
  /** Watch mode, on or off: while it is on, a change to the source asks for a run of the stories it reached. */
  .post(
    '/tests/watch',
    describeRoute({
      summary: 'Watch mode on or off: while it is on, a change runs the stories it reached',
    }),
    validator('json', z.object({ watching: z.boolean({ error: 'true or false' }) }), invalid),
    async (c) => {
      c.var.turbobook.watch(c.req.valid('json').watching);
      return c.json(await c.var.turbobook.tests());
    },
  )
  /** The stories whose source changed since their last run, with what that run said, and how many never ran. */
  .get(
    '/changed',
    live,
    describeRoute({
      summary: 'What changed: the stories that are tests whose source changed since their last run',
      hide: notInStaticBuild,
    }),
    async (c) => {
      const changed = await c.var.turbobook.changed();
      c.set('text', () => {
        const ids = changed.stories.map((story) => story.id);
        return blocks(
          '# Changed since their last run',
          ids.length === 0
            ? 'No story that has run changed since.'
            : `${ids.length} ${ids.length === 1 ? 'story' : 'stories'}:\n${changed.stories
                .slice(0, 50)
                .map((story) => `- \`${story.id}\`: it ${said(story.was)} before`)
                .join('\n')}${ids.length > 50 ? `\n- and ${ids.length - 50} more` : ''}`,
          changed.never.length > 0 &&
            `${changed.never.length} stories never ran: what they do now is not known.`,
          ids.length > 0 &&
            next([
              [
                `tests/run ${ids
                  .slice(0, 50)
                  .map((id) => `storyIds=${id}`)
                  .join(' ')}`,
                'runs them, and says which broke',
              ],
            ]),
          ids.length === 0 &&
            changed.never.length > 0 &&
            next([['tests/run', 'runs every story that is a test']]),
        );
      });
      return c.json(changed);
    },
  )
  /**
   * The project's own tools, read from its preview file: its `globalTypes` that have a `toolbar`,
   * with their defaults from its `initialGlobals`, and what could not be read there. The core's and
   * the addons' tools are not here: they are in their manager entries.
   */
  .get('/tools', async (c) => c.json(await c.var.turbobook.tools()))
  /** Every component that has stories: its id, its title, its file and its stories. */
  .get(
    '/components',
    describeRoute({ summary: 'Every component, with its stories' }),
    async (c) => {
      const components = [...componentsOf((await c.var.turbobook.index()).entries.values())].map(
        ([id, stories]) => ({
          id,
          title: stories[0].title,
          component: stories[0].component?.name,
          file: stories[0].importPath,
          stories: stories.map(({ id, name }) => ({ id, name })),
        }),
      );
      c.set('text', () =>
        blocks(
          `# Components (${components.length})`,
          components
            .map(
              (component) =>
                `- \`${component.id}\`: ${component.title}${component.component ? ` (<${component.component}>)` : ''}: ${component.stories.map((story) => story.name).join(', ')}`,
            )
            .join('\n'),
          next([
            [
              'component/<id>',
              'one component: what it is, its props, how to import it, and its stories with their code',
            ],
          ]),
        ),
      );
      return c.json(components);
    },
  )
  // What the editor of a story's code offers while someone types: the components the story's file
  // has, with their props. Asked for when a story's code becomes an editor, and not with the page.
  .get('/tags/:storyId', everyStory, async (c) => {
    const story = await c.var.turbobook.story(c.req.param('storyId'));
    if (!story) return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
    return c.json(await c.var.turbobook.tags(story));
  })
  /**
   * A component, as one needs it to use it or to write a story of it: what it is, its props, its
   * story file and what that file starts with, and every story with its code and how it last ran.
   */
  .get(
    '/component/:componentId',
    everyComponent,
    describeRoute({
      summary: 'A component: what it is, its props, how to import it, its stories with their code',
    }),
    async (c) => {
      const turbobook = c.var.turbobook;
      const componentId = c.req.param('componentId');
      const { entries } = await turbobook.index();
      const stories = componentsOf(entries.values()).get(componentId);
      if (!stories)
        return c.json(
          missing(`There is no component "${componentId}". \`components\` lists them.`),
          404,
        );
      const [first] = stories;
      const meta = first.component && (await turbobook.component(first.component));
      // How each story last ran, of its source as it is now: the facts that are valid for it, as `story/<id>` says.
      const ran = new Map(
        await Promise.all(
          stories.map(async (story) => {
            const read = await turbobook.story(story.id);
            const status =
              read && Object.keys(read.reports).length > 0 ? (read.status ?? 'success') : undefined;
            return [story.id, status] as const;
          }),
        ),
      );
      const file = first.importPath.replace(/^\//, '');
      const source = (await turbobook.story(first.id))?.source?.file;
      const code = source ? await turbobook.text(source).catch(() => '') : '';
      // How the story file imports the component, which a file next to it would write the same way.
      const from =
        source &&
        first.component &&
        path.relative(path.dirname(source), first.component.file).replace(/\.[cm]?[jt]sx?$/, '');
      const imported =
        from &&
        first.component &&
        `import ${first.component.exportName === 'default' ? first.component.name : `{ ${first.component.exportName} }`} from '${from.startsWith('.') ? from : `./${from}`}';`;
      const docs = [...entries.values()].find(
        (entry) => entry.type === 'docs' && entry.of === componentId,
      );
      const answer = {
        id: componentId,
        title: first.title,
        component: first.component?.name,
        description: meta?.description ?? '',
        props: meta?.props ?? [],
        file: first.importPath,
        /** What the story file says above its first story: its imports and its meta. */
        head: code ? head(code, stories) : undefined,
        docs: docs?.id,
        stories: stories.map((story) => ({
          id: story.id,
          name: story.name,
          description: story.description,
          code: story.code,
          status: ran.get(story.id),
        })),
      };
      c.set('text', () =>
        blocks(
          `# ${answer.title}${answer.component ? ` (<${answer.component}>)` : ''}`,
          `Stories in \`${file}\`${docs ? `; docs page \`docs/${docs.id}\`` : ''}. A story's id is \`${componentId}--\` and its export's name in kebab case: \`export const DiskFull\` is \`${componentId}--disk-full\`.`,
          imported && `In its story file the component is imported as \`${imported}\`.`,
          answer.description,
          answer.props.length > 0 &&
            `## Props\n\n${table(
              ['Prop', 'Type', 'Default', 'Description'],
              answer.props.map((prop) => [
                `${prop.name}${prop.required ? '' : '?'}`,
                `\`${prop.type}\``,
                prop.defaultValue ?? '',
                prop.description,
              ]),
            )}`,
          answer.head &&
            `## The story file starts with\n\nA new story goes in the same file, next to these:\n\n\`\`\`tsx\n${answer.head}\n\`\`\``,
          `## Stories (${answer.stories.length})`,
          ...answer.stories.map((story) =>
            blocks(
              `### ${story.name}: \`${story.id}\`, ${said(story.status)}`,
              story.description,
              story.code && `\`\`\`tsx\n${story.code}\n\`\`\``,
            ),
          ),
          turbobook.live &&
            next([
              [`tests/run files=${file}`, 'runs these stories, and says how each came out'],
              [`story/${answer.stories[0].id}`, 'one story, with how its last run went'],
            ]),
        ),
      );
      return c.json(answer);
    },
  )
  /**
   * A story: its entry in the index, its revision, and what its last run reported about itself:
   * how it was composed (`prepared`), and the status and count of every fact that has one (`facts`).
   * And the parameters the toolbar draws from, from the text (`StoryEntry.parameters`).
   * Not where its files are on this machine: an answer is also a file of a static build, for anyone to read.
   */
  .get(
    '/story/:storyId',
    everyStory,
    describeRoute({ summary: 'A story: its file, its args, its code, and how its last run went' }),
    async (c) => {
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
        reports: kept,
        parameters,
        globals,
        problems,
      } = story;
      // What a tab shows of a fact, for every fact that says it (`FactFields`). The facts themselves are their panels' to ask for.
      const facts: Record<string, FactFields> = {};
      for (const [kind, { value }] of Object.entries(kept)) {
        const { status, count } = (
          typeof value === 'object' && value !== null ? value : {}
        ) as FactFields;
        if (status !== undefined || count !== undefined) facts[kind] = { status, count };
      }
      c.set('text', () =>
        blocks(
          `# ${title.split('/').join(' / ')} / ${name}: \`${id}\``,
          `\`${importPath.replace(/^\//, '')}:${story.line}\`, export \`${exportName}\`. Component \`${componentId}\`. Its page: \`${page}\`.${tags.length > 0 ? ` Tags: ${tags.join(', ')}.` : ''}`,
          description,
          `Its last run, of its source as it is now: ${said(status ?? (Object.keys(kept).length > 0 ? 'success' : undefined))}.${Object.entries(
            facts,
          )
            .map(
              ([kind, fact]) =>
                ` ${kind}: ${[fact.status && said(fact.status), fact.count !== undefined && `${fact.count}`].filter(Boolean).join(', ')}.`,
            )
            .join('')}`,
          prepared &&
            Object.keys(prepared.args).length > 0 &&
            `Args: ${Object.entries(prepared.args)
              .map(([arg, value]) => `${arg} = ${short(value, 60)}`)
              .join(', ')}`,
          story.code && `\`\`\`tsx\n${story.code}\n\`\`\``,
          c.var.turbobook.live &&
            next([[`tests/run storyIds=${id}`, 'runs it, and says how it came out']]),
        ),
      );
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
        // What the toolbar draws from, read from the text: so it is right before the story ran.
        ...(parameters && { parameters }),
        ...(globals && { globals }),
        ...(problems && { problems }),
      });
    },
  )
  /** A picture of the story as its last run left it, when that run was asked for pictures and is of its source as it is now. */
  .get(
    '/picture/:storyId',
    describeRoute({
      summary: 'A picture of a story (PNG), from its last run with pictures',
      hide: notInStaticBuild,
    }),
    async (c) => {
      const storyId: StoryId = c.req.param('storyId');
      const story = await c.var.turbobook.story(storyId);
      if (!story) return c.json(missing(`There is no story "${storyId}".`), 404);
      const picture = story.reports[reports.picture.kind]?.value;
      if (typeof picture !== 'string')
        return c.json(
          missing(
            `There is no picture of "${storyId}" as its source is now. A run makes one when asked: \`tests/run storyIds=${storyId} pictures=true\`.`,
          ),
          404,
        );
      return c.body(Buffer.from(picture, 'base64'), 200, { 'content-type': 'image/png' });
    },
  );

export type Core = typeof core;
