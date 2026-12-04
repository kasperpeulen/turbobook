// What an endpoint of the API gets as `c.var.turbobook`: the list of stories, component meta, and each story with the
// facts of its last run. It is the same in dev and in a static build; what differs is handed in:
// how a revision is found, and whether a browser is there to run stories.
import path from 'node:path';
import { getDescription, getProps } from 'component-meta';

import {
  reports as defs,
  STATUS_ORDER,
  storyPageUrl,
  type ChangeKey,
  type ComponentMeta,
  type FactFields,
  type Prepared,
  type ProjectFacts,
  type RenderFact,
  type ServerReport,
  type Status,
  type Statuses,
  type Tool,
} from '../src/shared/contracts.ts';
import type { ServerApi } from '../src/shared/server-api.ts';
import type { Fact, Runner } from './vitest/runner.ts';
import type { Declared } from './declared.ts';
import { createReports } from './reports.ts';
import type { Signal } from './signal.ts';
import { buildIndex, type Entry, type StoryEntry, type StoryIndex } from './story-index.ts';

type Options = {
  root: string;
  /** Where Turbobook is served, without a trailing slash. */
  base: string;
  stories: string[];
  declared: () => Promise<Declared>;
  resolve: (source: string, importer: string) => Promise<string | undefined>;
  /** The revision of what a story's page loads. `null` asks for that of the preview file. */
  rev: (story: StoryEntry | null) => Promise<string>;
  signal: Signal;
  /** What runs stories outside a tab, if there is to be one. */
  runner?: Runner;
  /** Where reports outlive the server. */
  reportsFile?: string;
  /** False in a static build: nothing changes after it, and nobody waits for a run. */
  live: boolean;
};

const SCRIPT = /\.(m|c)?[jt]sx?$/;
/** Watch mode: how long the project has to be quiet after a change before the stories it reached run again. */
const QUIET_MS = 200;
/** Statuses that change within this time are told as one change: a round of runs can change many. */
const STATUSES_MS = 1_000;

const worst = (facts: ServerReport[]): Status | undefined => STATUS_ORDER.find((status) => facts.some((fact) => (fact.value as FactFields | null)?.status === status));

/** The toolbar as the preview file declares it: every global type that asks for a place in it. */
const toolsOf = (facts: ProjectFacts | undefined): Tool[] =>
  Object.entries(facts?.globalTypes ?? {}).flatMap(([global, type]) => (type.toolbar ? [{ ...type.toolbar, title: type.toolbar.title ?? type.description ?? global, global }] : []));

export function createServerApi({ root, base, stories, declared, resolve, rev, signal, runner, reportsFile, live }: Options) {
  const store = createReports(reportsFile);
  const parsed = new Map<string, Promise<Entry[]>>();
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

  /** Every page asks for the statuses, and working them out looks at every story. So they are kept until one may be another. */
  let statuses: Promise<Statuses> | undefined;
  let statusesDue: NodeJS.Timeout | undefined;
  const statusesChanged = () => {
    statuses = undefined;
    statusesDue ??= setTimeout(() => {
      statusesDue = undefined;
      signal.bump('statuses');
    }, STATUSES_MS).unref();
  };

  function keep(story: StoryEntry, storyRev: string, projectRev: string, facts: Fact[]) {
    const at = Date.now();
    const status = worst(Object.values(store.valid(story.id, storyRev)));
    let changed = false;
    for (const { kind, scope, value } of facts) {
      if (scope === 'story') changed = store.put({ kind, storyId: story.id, value, at, by: 'test', rev: storyRev }) || changed;
      // Every run reports the project's facts. They are news once per revision of the preview file.
      else if (store.put({ kind, storyId: null, value, at, by: 'test', rev: projectRev })) signal.bump('project');
    }
    if (changed) signal.bump(`story:${story.id}`);
    if (worst(Object.values(store.valid(story.id, storyRev))) !== status) statusesChanged();
  }

  /** One run at a time. A run that is asked for while another is under way starts after it. */
  let running: Promise<unknown> = Promise.resolve();
  let watching = false;
  /**
   * A run someone asked for: of these stories, or of every story. A story that has a run of its
   * current revision is not run again, unless `force` says so. Resolves to how many ran and which
   * of those failed, or to `null` when there is nothing to run stories with.
   */
  function run(ids?: string[], force = false) {
    const turn = running.then(async () => {
      if (!runner) return null;
      const all = [...(await getIndex()).entries.values()].filter((entry): entry is StoryEntry => entry.type === 'story');
      let asked = ids ? all.filter((story) => ids.includes(story.id)) : all;
      const result = { ran: 0, failed: [] as { id: string; message: string }[] };
      for (let attempt = 0; attempt < 3 && asked.length > 0; attempt++) {
        const before = new Map(await Promise.all(asked.map(async (story) => [story.id, await rev(story)] as const)));
        const due = force && attempt === 0 ? asked : asked.filter((story) => !store.valid(story.id, before.get(story.id)!)[defs.render.kind]);
        if (due.length === 0) break;
        const heard = await runner.run(due);
        if (!heard) return null;
        const projectRev = await rev(null);
        asked = [];
        for (const story of due) {
          const facts = heard.get(story.id) ?? [];
          // A page that never got as far as rendering the story says nothing about the story.
          const render = facts.find((fact) => fact.kind === defs.render.kind)?.value as RenderFact | undefined;
          if (!render || render.phase === 'loading') continue;
          // A file can change while the story runs. Then nobody knows which code the run saw, so it runs again.
          if ((await rev(story)) !== before.get(story.id)) {
            asked.push(story);
            continue;
          }
          keep(story, before.get(story.id)!, projectRev, facts);
          result.ran++;
          if (render.phase === 'failed') result.failed.push({ id: story.id, message: render.error?.message ?? 'It failed.' });
        }
      }
      return result;
    });
    running = turn.catch(() => {});
    return turn;
  }

  let quiet: NodeJS.Timeout | undefined;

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
      async statuses() {
        touch('statuses');
        const { entries } = await api.index();
        return (statuses ??= (async () => {
          const found: Statuses = {};
          for (const entry of entries.values()) {
            const status = entry.type === 'story' && worst(Object.values(store.valid(entry.id, await rev(entry))));
            if (status) found[entry.id] = status;
          }
          return found;
        })());
      },
      declared,
      async project() {
        touch('project');
        const projectRev = await rev(null);
        const read = () => store.valid(null, projectRev)[defs.project.kind]?.value as ProjectFacts | undefined;
        return { facts: read(), tools: toolsOf(read()), rev: projectRev };
      },
      component(ref) {
        touch(`component:${ref.file}`);
        const key = `${ref.file}#${ref.exportName}`;
        if (!meta.has(key)) {
          // The extractor names a kind with a string. They are the names the contracts list.
          const found = getProps(ref.file, ref.exportName, path.join(root, '.turbobook')).then((props) => ({ ref, description: getDescription(ref.file, ref.exportName), props: props as ComponentMeta['props'] }));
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

    run,

    /** Watch mode: while it is on, a change runs the stories it reached, once the saving stops. */
    watch(on?: boolean) {
      if (on !== undefined) watching = on;
      return watching;
    },

    /**
     * Files changed. `stale` says whether the revision of a story (`null`: of the preview file) may
     * be another one now. Every key that something behind it changed for is bumped, and nothing else.
     */
    async changed(files: string[], stale: (story: StoryEntry | null) => boolean) {
      // The line a story is on moves with every edit above it. That alone is no change to the list.
      const list = async () => JSON.stringify([...(await getIndex()).entries.values()], (key, value) => (key === 'line' ? undefined : value));
      if (files.some((file) => stories.some((pattern) => path.matchesGlob(path.relative(root, file), pattern)))) {
        // A list nobody asked for yet is in no answer.
        // `null`: it was asked for and could not be read. That is in the answers too, as their failure.
        const before = index && (await list().catch(() => null));
        for (const file of files) parsed.delete(file);
        index = undefined;
        statuses = undefined;
        if (before !== undefined && before !== (await list().catch(() => null))) signal.bump('index');
      }
      const { entries } = await getIndex();
      store.prune((id) => entries.has(id));

      // Component meta is read from TypeScript's types. Those follow imports that Vite's graph does
      // not have (type-only ones), so a change to any script asks again for every meta that was handed out.
      if (files.some((file) => SCRIPT.test(file))) {
        for (const file of new Set([...meta.keys()].map((key) => key.slice(0, key.lastIndexOf('#'))))) signal.bump(`component:${file}`);
        meta.clear();
      }

      // A story whose revision is another one has no valid facts until it has run again, so no status either.
      for (const entry of entries.values()) {
        if (entry.type !== 'story' || !stale(entry)) continue;
        signal.bump(`story:${entry.id}`);
        if (worst(store.kept(entry.id))) statusesChanged();
      }
      if (stale(null)) signal.bump('project');

      // Nothing runs because a file changed, unless watch mode is on. Then every story without a run
      // of its current revision runs, once the saving stops.
      clearTimeout(quiet);
      if (watching) quiet = setTimeout(() => void run().catch(() => {}), QUIET_MS).unref();
    },

    close() {
      clearTimeout(quiet);
      clearTimeout(statusesDue);
      store.flush();
    },
  };
}
