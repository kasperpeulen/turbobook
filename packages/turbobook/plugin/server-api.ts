// What an endpoint of the API gets as `c.var.turbobook`: the list of stories, component meta, and each story with the
// facts of its last run. It is the same in dev and in a static build; what differs is handed in:
// how a revision is found, and whether a browser is there to run stories.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { isCSSRequest } from 'vite';

import {
  COLLECT_WAIT_MS,
  isInline,
  isTest,
  reports as defs,
  STATUS_ORDER,
  storyPageUrl,
  type ChangeKey,
  type ComponentMeta,
  type FactFields,
  type Found,
  type Prepared,
  type RenderFact,
  type ServerReport,
  type Status,
  type ProjectTools,
  type SourceProblem,
  type Statuses,
  type StoryId,
} from '../src/shared/contracts.ts';
import type { ServerApi } from '../src/shared/server-api.ts';
import type { Collector, Fact } from './collector.ts';
import { highlight, markdown } from './mdx.ts';
import { readProjectTools } from './project-tools.ts';
import type { ProjectRenderer } from './renderer.ts';
import { createReports } from './reports.ts';
import type { Signal } from './signal.ts';
import { buildIndex, type Entry, type StoryEntry, type StoryIndex } from './story-index.ts';
import { createTests, type Runner } from './tests.ts';

type Options = {
  root: string;
  /** Where Turbobook is served, without a trailing slash. */
  base: string;
  stories: string[];
  /** The project's preview file, where its own tools are declared. */
  previewFile?: string;
  /** The project's renderer, which reads a component's props. */
  renderer?: () => Promise<ProjectRenderer | undefined>;
  /** Told once per text of the preview file, when the server could not read a tool in it. */
  onProblems?: (problems: SourceProblem[]) => void;
  resolve: (source: string, importer: string) => Promise<string | undefined>;
  /** The revision of what a story's page loads. `null` asks for that of the preview file. */
  rev: (story: StoryEntry | null) => Promise<string>;
  signal: Signal;
  /** The browser that runs stories, if there is to be one. */
  collector?: Collector;
  /** Where reports outlive the server. */
  reportsFile?: string;
  /** False in a static build: nothing changes after it, and nobody waits for a run. */
  live: boolean;
};

/** Statuses that change within this time are told as one change: a round of runs can change many. */
const STATUSES_MS = 1_000;

const statusOf = (fact: ServerReport | undefined) =>
  (fact?.value as FactFields | null | undefined)?.status;
const worst = (facts: ServerReport[]): Status | undefined =>
  STATUS_ORDER.find((status) => facts.some((fact) => statusOf(fact) === status));

export function createServerApi({
  root,
  base,
  stories,
  previewFile,
  renderer = async () => undefined,
  onProblems,
  resolve,
  rev,
  signal,
  collector,
  reportsFile,
  live,
}: Options) {
  /** The project's tools, kept for the text of the preview file they were read from. */
  let tools: { code: string; read: ProjectTools } | undefined;
  const store = createReports(reportsFile);
  const parsed: Parameters<typeof buildIndex>[3] = new Map();
  const meta = new Map<string, Promise<ComponentMeta | undefined>>();
  let index: Promise<StoryIndex> | undefined;
  // A story file is often broken while it is being edited. Until every file can be read again the
  // index stays as it last was: the sidebar keeps working, and the story's own page says what is
  // wrong. With no earlier index there is nothing to keep, and the error is the answer.
  let lastIndex: StoryIndex | undefined;
  const readIndex = () =>
    buildIndex(root, stories, resolve, parsed).then(
      (read) => (lastIndex = read),
      (error) => {
        if (!lastIndex) throw error;
        console.warn(`Turbobook: the story index stays as it was. ${error?.message ?? error}`);
        return lastIndex;
      },
    );

  const getIndex = () => (index ??= readIndex());

  /**
   * What the kept runs say of the project: the status of every story that has one, and what was
   * found per kind of fact. Every page asks for it, and working it out looks at every story. So it
   * is kept until a status may be another.
   */
  let known: Promise<{ statuses: Statuses; found: Found }> | undefined;
  const know = (entries: StoryIndex['entries']) =>
    (known ??= (async () => {
      const statuses: Statuses = {};
      /** Per kind of fact: how many stories need someone, and the first story of every status. */
      const kinds = new Map<string, { count: number; first: Partial<Record<Status, StoryId>> }>();
      for (const entry of entries.values()) {
        // An inline story of a docs page has no row, and its status is the docs page's business.
        if (entry.type !== 'story' || isInline(entry)) continue;
        const facts = store.valid(entry.id, await rev(entry));
        const status = worst(Object.values(facts));
        if (status) statuses[entry.id] = status;
        // What the tests found is of the stories that are tests.
        if (!isTest(entry)) continue;
        for (const [kind, fact] of Object.entries(facts)) {
          const status = statusOf(fact);
          if (!status) continue;
          const kept = kinds.get(kind) ?? kinds.set(kind, { count: 0, first: {} }).get(kind)!;
          if (status === 'error' || status === 'warning') kept.count++;
          kept.first[status] ??= entry.id;
        }
      }
      const found = [...kinds].map(([kind, { count, first }]): [string, Found[string]] => {
        const status = STATUS_ORDER.find((status) => first[status])!;
        return [kind, { status, count, storyId: first[status]! }];
      });
      return { statuses, found: Object.fromEntries(found) };
    })());
  let statusesDue: NodeJS.Timeout | undefined;
  const tellStatuses = () => {
    if (!statusesDue) return;
    clearTimeout(statusesDue);
    statusesDue = undefined;
    signal.bump('statuses');
  };
  const statusesChanged = () => {
    known = undefined;
    statusesDue ??= setTimeout(tellStatuses, STATUSES_MS).unref();
  };

  /** What one run of a story reported, in place of what was kept of the story. */
  function keep(storyId: StoryId, storyRev: string, projectRev: string, facts: Fact[]) {
    const at = Date.now();
    /** What every fact of the story says its status is: the sidebar and the test widget show nothing else of it. */
    const said = () =>
      JSON.stringify(
        Object.entries(store.valid(storyId, storyRev))
          .map(([kind, fact]) => [kind, statusOf(fact)])
          .sort(),
      );
    const before = said();
    const own = facts
      .filter((fact) => fact.scope === 'story')
      .map(({ kind, value }): ServerReport => ({
        kind,
        storyId,
        value,
        at,
        by: 'collector',
        rev: storyRev,
      }));
    if (store.replace(storyId, own)) signal.bump(`story:${storyId}`);
    // Every run reports the project's facts. They are news once per revision of the preview file.
    for (const { kind, scope, value } of facts)
      if (
        scope === 'project' &&
        store.put({ kind, storyId: null, value, at, by: 'collector', rev: projectRev })
      )
        signal.bump('project');
    if (said() !== before) statusesChanged();
  }

  const collecting = new Map<string, Promise<RenderFact | undefined>>();
  /** Stories the browser gave up on (their page never got as far as rendering), with the revision that was tried. */
  const gaveUp = new Map<string, string>();
  /**
   * A page needs what only a run of its story can tell. That is not someone asking for a run: the
   * story runs in the server's browser only when no run of its current revision is kept, and not a
   * second time when the browser gave up on it. Resolves to how the run ended, or to nothing when
   * none was kept.
   */
  function collect(story: StoryEntry): Promise<RenderFact | undefined> {
    if (!collector) return Promise.resolve(undefined);
    const running = collecting.get(story.id);
    if (running) return running;
    const work = (async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const before = await rev(story);
        if (store.valid(story.id, before)[defs.render.kind] || gaveUp.get(story.id) === before)
          return;
        const facts = await collector.run(story.id);
        if (!facts) return;
        if (facts.length === 0) return void gaveUp.set(story.id, before);
        // A file can change while the story runs. Then nobody knows which code the run saw, so it runs again.
        if ((await rev(story)) !== before) continue;
        keep(story.id, before, await rev(null), facts);
        return facts.find((fact) => fact.kind === defs.render.kind)?.value as
          | RenderFact
          | undefined;
      }
    })().finally(() => collecting.delete(story.id));
    collecting.set(story.id, work);
    return work;
  }

  /**
   * A read that needs a run waits for it a short time, and answers without it after that. The time
   * starts when the browser is up and warm: the first page after a cold start waits for that, so
   * it is as complete as every later one.
   */
  const collectSoon = (story: StoryEntry) =>
    live && collector
      ? Promise.race([
          collect(story),
          collector.ready().then(() => delay(COLLECT_WAIT_MS, undefined, { ref: false })),
        ])
      : collect(story);

  /**
   * What runs the stories someone asked for: the server's own browser, a few at a time, so a page
   * that needs a run waits behind those few and not behind the whole run. It is all `tests.ts`
   * knows of running, and the one thing a test runner takes the place of.
   */
  const browser: Runner = async (storyIds, { signal: stop, reported }) => {
    const waiting = [...storyIds];
    let missing = false;
    await Promise.all(
      Array.from({ length: collector?.concurrency ?? 1 }, async () => {
        for (
          let storyId = waiting.shift();
          storyId !== undefined && !stop.aborted && !missing;
          storyId = waiting.shift()
        ) {
          const facts = collector ? await collector.run(storyId).catch(() => []) : null;
          // Nothing from a browser that is there: its page went away, and the story did not come up. The next one starts a new page.
          if (facts || collector?.available()) reported(storyId, facts ?? []);
          else missing = true;
        }
      }),
    );
    if (missing) throw new Error('There is no browser to run the stories in.');
  };
  const storyOf = async (storyId: StoryId) => {
    const entry = (await getIndex()).entries.get(storyId);
    return entry?.type === 'story' ? entry : undefined;
  };
  const tests = createTests({
    run: browser,
    rev: async (storyId) => {
      const story = await storyOf(storyId);
      return story && rev(story);
    },
    keep: async (storyId, storyRev, facts) => {
      // A page that waits for this story does not try it again at this revision.
      if (facts.length === 0) return void gaveUp.set(storyId, storyRev);
      gaveUp.delete(storyId);
      keep(storyId, storyRev, await rev(null), facts);
    },
    changed() {
      // A run that is over and a tree that does not show it yet would be two answers to one question.
      if (!tests.state().running) tellStatuses();
      signal.bump('tests');
    },
  });
  /**
   * The stories a run of every story is of: those that are tests, as in Storybook. Not one tagged
   * `!test`, and not the inline story of a docs page, which has no row in the sidebar.
   */
  const everyTest = async () =>
    [...(await getIndex()).entries.values()].flatMap((entry) =>
      entry.type === 'story' && isTest(entry) ? [entry.id] : [],
    );

  /** The api, telling `touch` every key an answer is computed from before it reads what is behind the key. */
  const make = (touch: (key: ChangeKey) => void): ServerApi => {
    const api: ServerApi = {
      live,
      index() {
        touch('index');
        return getIndex();
      },
      async story(id) {
        touch(`story:${id}`);
        const entry = (await api.index()).entries.get(id);
        if (entry?.type !== 'story') return undefined;
        if (!store.valid(id, await rev(entry))[defs.render.kind]) await collectSoon(entry);
        const storyRev = await rev(entry);
        const facts = store.valid(id, storyRev);
        return {
          ...entry,
          rev: storyRev,
          page: storyPageUrl(base, { storyId: id, args: {}, globals: {} }),
          prepared: facts[defs.prepared.kind]?.value as Prepared | undefined,
          reports: facts,
          status: worst(Object.values(facts)),
          source: { file: path.join(root, entry.importPath), line: entry.line },
        };
      },
      async docs(id) {
        touch(`docs:${id}`);
        const entry = (await api.index()).entries.get(id);
        return entry?.type === 'docs' ? entry : undefined;
      },
      markdown,
      highlight,
      // A Markdown file a docs page imports (`<Markdown>{readme}</Markdown>`). Only one of the project's own.
      async text(file) {
        if (path.relative(root, file).startsWith('..'))
          throw new Error(`${file} is not a file of the project.`);
        return readFile(file, 'utf8');
      },
      async statuses() {
        touch('statuses');
        return (await know((await api.index()).entries)).statuses;
      },
      async found() {
        touch('statuses');
        return (await know((await api.index()).entries)).found;
      },
      async tests() {
        touch('tests');
        return tests.state();
      },
      run: async (storyIds) => tests.ask(storyIds ?? (await everyTest())),
      stop: tests.stop,
      watch: tests.watch,
      async tools() {
        // A change to the preview file is a change of the key `project`: its revision is asked for, so the server watches it.
        touch('project');
        await rev(null);
        const code = previewFile ? await readFile(previewFile, 'utf8').catch(() => '') : '';
        if (tools?.code !== code) {
          tools = {
            code,
            read:
              previewFile && code
                ? readProjectTools(previewFile, code, root)
                : { tools: [], initialGlobals: {}, problems: [] },
          };
          if (tools.read.problems.length > 0) onProblems?.(tools.read.problems);
        }
        return tools.read;
      },
      component(ref) {
        touch(`component:${ref.file}`);
        const key = `${ref.file}#${ref.exportName}`;
        if (!meta.has(key)) {
          // The renderer reads them: what a component's props are depends on its framework. What it
          // cannot read has no props: a page that shows them is shown without, and the reason is said here.
          const found = renderer()
            .then(
              async (found) =>
                found && { ref, ...(await found.node.component(ref.file, ref.exportName, root)) },
            )
            .catch(
              (error) =>
                void console.warn(
                  `Turbobook: the props of ${ref.name} (${path.relative(root, ref.file)}) could not be read. ${error?.message ?? error}`,
                ),
            );
          meta.set(key, found);
        }
        return meta.get(key)!;
      },
    };
    return api;
  };

  return {
    api: make(() => {}),

    /**
     * The api for the answer at one address. The change signal learns every key the answer is
     * computed from, at the moment it is read: a change during the read then names the answer too.
     */
    answering: (path: string) => make((key) => signal.depends(key, path)),

    /** Resolves when no run someone asked for is under way. */
    idle: tests.idle,

    /**
     * Files changed. `stale` says whether the revision of a story (`null`: of the preview file) may
     * be another one now. Every key that something behind it changed for is bumped, and nothing else.
     */
    async changed(files: string[], stale: (story: StoryEntry | null) => boolean) {
      // The line a story is on moves with every edit above it, and how a story or a page is written
      // changes with every edit of it. Neither is a change to the list.
      const list = async () =>
        JSON.stringify([...(await getIndex()).entries.values()], (key, value) =>
          key === 'line' || key === 'code' || key === 'parts' ? undefined : value,
        );
      if (
        files.some((file) =>
          stories.some((pattern) => path.matchesGlob(path.relative(root, file), pattern)),
        )
      ) {
        // A list nobody asked for yet is in no answer.
        // `null`: it was asked for and could not be read. That is in the answers too, as their failure.
        const before = index && (await list().catch(() => null));
        for (const file of files) parsed.delete(file);
        index = undefined;
        known = undefined;
        if (before !== undefined && before !== (await list().catch(() => null)))
          signal.bump('index');
      }
      const { entries } = await getIndex();
      store.prune((id) => entries.has(id));
      // A docs page whose file changed may read differently now.
      for (const entry of entries.values())
        if (entry.type === 'docs' && files.includes(path.join(root, entry.importPath)))
          signal.bump(`docs:${entry.id}`);

      // Component meta is read from TypeScript's types. Those follow imports that Vite's graph does
      // not have (type-only ones), and a component may be a file of another kind than a script
      // (`.vue`), so a change to any file but a stylesheet asks again for every meta that was handed out.
      if (files.some((file) => !isCSSRequest(file))) {
        for (const file of new Set(
          [...meta.keys()].map((key) => key.slice(0, key.lastIndexOf('#'))),
        ))
          signal.bump(`component:${file}`);
        meta.clear();
      }

      // A story whose revision is another one has no valid facts until it has run again, so no status either.
      const reached: StoryId[] = [];
      for (const entry of entries.values()) {
        if (entry.type !== 'story' || !stale(entry)) continue;
        reached.push(entry.id);
        signal.bump(`story:${entry.id}`);
        if (worst(store.kept(entry.id))) statusesChanged();
      }
      if (stale(null)) signal.bump('project');

      // A story that is on someone's screen runs again at once: its page hears the signal and asks.
      // The rest runs again when someone asks, and in watch mode someone has.
      tests.reached(reached);
    },

    close() {
      tests.close();
      clearTimeout(statusesDue);
      store.flush();
    },
  };
}
