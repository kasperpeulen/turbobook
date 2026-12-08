import { readFile } from 'node:fs/promises';
import path from 'node:path';

// What an endpoint of the API gets as `c.var.turbobook`: the list of stories, component meta, and each story with the
// facts of its last run. It is the same in dev and in a static build; what differs is handed in:
// how a revision is found, and what runs a story when someone asks for a run.
import type { FormatConfig } from 'oxfmt';
import { isCSSRequest } from 'vite';

import { firstElement, takesArgs } from '../src/shared/code-element.ts';
import {
  isTest,
  reports as defs,
  STATUS_ORDER,
  storyPageUrl,
  type ChangeKey,
  type ComponentMeta,
  type ErrorInfo,
  type FactFields,
  type Found,
  type Asked,
  type Changed,
  type Prepared,
  type RunAsk,
  type RunOutcome,
  type ServerReport,
  type Status,
  type ProjectTools,
  type SourceProblem,
  type Statuses,
  type StoryId,
} from '../src/shared/contracts.ts';
import type { ServerApi } from '../src/shared/server-api.ts';
import { highlight, markdown } from './mdx.ts';
import { readProjectTools } from './project-tools.ts';
import type { ProjectRenderer } from './renderer.ts';
import { createReports } from './reports.ts';
import type { Signal } from './signal.ts';
import { componentImports, expressionOf, formatted, NARROW, WIDE } from './snippet.ts';
import { buildIndex, type StoryEntry, type StoryIndex } from './story-index.ts';
import { createTests, type Fact, type Runner } from './tests.ts';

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
  /** What runs the stories someone asks a run of. Without it a run says that nothing can run them. */
  run?: Runner;
  /** These files are as they are on disk now: told before a run of them, so it cannot be of what they were. */
  refresh?: (files: string[]) => Promise<void>;
  /** Where reports outlive the server. */
  reportsFile?: string;
  /** False in a static build: nothing changes after it. */
  live: boolean;
  /** Tags every story starts with, after Storybook's own: `screenshot` when the project compares every story with its picture. */
  tags?: string[];
  /** How the project formats its code (`TurbobookOptions.format`). */
  format?: FormatConfig;
};

/** Statuses that change within this time are told as one change: a round of runs can change many. */
const STATUSES_MS = 1_000;

const statusOf = (fact: ServerReport | undefined) =>
  (fact?.value as FactFields | null | undefined)?.status;
/** What a fact that says `error` failed with: its own `error`, a step's, or how many it found. */
function errorOf({ kind, value }: ServerReport): Omit<NonNullable<RunOutcome['error']>, 'kind'> {
  const fact = value as {
    error?: ErrorInfo;
    steps?: { status: string; error?: ErrorInfo }[];
    count?: number;
  } | null;
  const error = fact?.error ?? fact?.steps?.find((step) => step.status === 'failed')?.error;
  if (error) return { message: error.message, ...(error.at && { at: error.at }) };
  return { message: `${kind} found ${fact?.count ?? 'something'} to fix.` };
}

/** How a run went that reported these facts: the worst status among them, and `success` when none says one. Nothing: no run. */
const ran = (facts: ServerReport[]): Status | undefined =>
  facts.length === 0 ? undefined : (worst(facts) ?? 'success');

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
  run,
  refresh = async () => {},
  reportsFile,
  live,
  tags = [],
  format,
}: Options) {
  /** The project's tools, kept for the text of the preview file they were read from. */
  let tools: { code: string; read: ProjectTools } | undefined;
  const store = createReports(reportsFile);
  const parsed: Parameters<typeof buildIndex>[3] = new Map();
  const meta = new Map<string, Promise<ComponentMeta | undefined>>();
  /** What the renderer wrote of the stories of a file, by story id. */
  const snippets = new Map<string, Promise<Record<string, string>>>();
  /** The files an answer read as text (`text`). */
  const read = new Set<string>();
  let index: Promise<StoryIndex> | undefined;
  // A story file is often broken while it is being edited. Until every file can be read again the
  // index stays as it last was: the sidebar keeps working, and the story's own page says what is
  // wrong. With no earlier index there is nothing to keep, and the error is the answer.
  let lastIndex: StoryIndex | undefined;
  const readIndex = () =>
    buildIndex(root, stories, resolve, parsed, undefined, tags).then(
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
        // A status is what a test found, as in Storybook: a story that is no test has none, also
        // when a run of it failed on purpose. So the test widget's counts, its lines and the
        // sidebar's marks are of the same stories. An inline story of a docs page is no test.
        if (entry.type !== 'story' || !isTest(entry)) continue;
        const facts = store.valid(entry.id, await rev(entry));
        const status = worst(Object.values(facts));
        if (status) statuses[entry.id] = status;
        for (const [kind, fact] of Object.entries(facts)) {
          const status = statusOf(fact);
          if (!status) continue;
          const kept = kinds.getOrInsertComputed(kind, () => ({ count: 0, first: {} }));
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
          .map(([kind, fact]) => [kind, statusOf(fact)] as const)
          .sort(([a], [b]) => (a < b ? -1 : 1)),
      );
    const before = said();
    const own = facts
      .filter((fact) => fact.scope === 'story')
      .map(({ kind, value }): ServerReport => ({ kind, storyId, value, at, rev: storyRev }));
    if (store.replace(storyId, own)) signal.bump(`story:${storyId}`);
    // Every run reports the project's facts. They are news once per revision of the preview file.
    for (const { kind, scope, value } of facts)
      if (scope === 'project' && store.put({ kind, storyId: null, value, at, rev: projectRev }))
        signal.bump('project');
    if (said() !== before) statusesChanged();
  }

  /** Without anything to run a story with, a run that is asked for ends at once and says so. */
  const nothing: Runner = async () => {
    throw new Error('There is nothing to run the stories with.');
  };
  const storyOf = async (storyId: StoryId) => {
    const entry = (await getIndex()).entries.get(storyId);
    return entry?.type === 'story' ? entry : undefined;
  };
  const tests = createTests({
    run: run ?? nothing,
    rev: async (storyId) => {
      const story = await storyOf(storyId);
      return story && rev(story);
    },
    keep: async (storyId, storyRev, facts) => keep(storyId, storyRev, await rev(null), facts),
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
        const storyRev = await rev(entry);
        const facts = store.valid(id, storyRev);
        return {
          ...entry,
          rev: storyRev,
          page: storyPageUrl(base, { storyId: id, args: {}, globals: {} }),
          prepared: facts[defs.prepared.kind]?.value as Prepared | undefined,
          reports: facts,
          // By the rule of `statuses`: a story that is no test has none.
          status: isTest(entry) ? worst(Object.values(facts)) : undefined,
          source: { file: path.join(root, entry.importPath), line: entry.line },
        };
      },
      async tags(story) {
        const file = path.join(root, story.importPath);
        const found = await Promise.all(
          componentImports(await readFile(file, 'utf8')).map(
            async ({ local, imported, source }) => {
              const from = await resolve(source, file);
              // A file of the project: the types of a package are the package's to document.
              if (!from || from.includes('/node_modules/')) return [];
              const meta = await api.component({ file: from, exportName: imported, name: local });
              return meta && meta.props.length > 0 ? [[local, meta.props] as const] : [];
            },
          ),
        );
        return Object.fromEntries(found.flat());
      },
      async code(story) {
        const coloured = async (text: string) => ({ text, html: await highlight(text) });
        const file = path.join(root, story.importPath);
        const written = snippets.getOrInsertComputed(file, () =>
          renderer()
            .then(async (found) => (await found?.node.snippets?.(file, story.title)) ?? {})
            // What the renderer cannot write is a story without such code: it is shown as it is written.
            .catch(
              (error) => (
                console.warn(
                  `Turbobook: the code of the stories of ${story.importPath} could not be written. ${error?.message ?? error}`,
                ),
                {}
              ),
            ),
        );
        const declaration = (await written)[story.id];
        const drawn = declaration === undefined ? undefined : expressionOf(declaration);
        // A story as it is written, for a renderer that writes no such code, stays as its file has it.
        if (!drawn) return story.code === undefined ? undefined : coloured(story.code);
        const [wide, narrow] = await Promise.all(
          [WIDE, NARROW].map((width) => formatted(drawn.code, width, format)),
        );
        // Code that takes no args has its props written in it, as JSX or as a function that draws
        // on its own: its controls are of its elements, and start with the story's component.
        const element = takesArgs(wide) ? undefined : firstElement(wide, story.component?.name);
        return {
          ...(await coloured(wide)),
          edit: drawn.jsx ? 'jsx' : 'function',
          ...(element && { element }),
          // What the meta says its component is put together of: the controls offer it for the elements of the code.
          ...(element && story.subcomponents && { subcomponents: story.subcomponents }),
          ...(narrow !== wide && { narrow: await coloured(narrow) }),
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
        touch(`file:${file}`);
        read.add(file);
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
      async run({ storyIds, files, pictures }: RunAsk = {}) {
        // A file that was just written may not have reached the watcher yet.
        if (files?.length) await refresh(files.map((file) => path.resolve(root, file)));
        const named = new Set(
          (files ?? []).map((file) => `/${path.relative(root, path.resolve(root, file))}`),
        );
        const inFiles = [...(await getIndex()).entries.values()].flatMap((entry) =>
          entry.type === 'story' && named.has(entry.importPath) ? [entry.id] : [],
        );
        const ids = [
          ...new Set(storyIds || files ? [...(storyIds ?? []), ...inFiles] : await everyTest()),
        ];
        const was: Asked['was'] = {};
        for (const id of ids) was[id] = ran(store.kept(id));
        tests.ask(ids, { pictures });
        return { storyIds: ids, was };
      },
      async outcome({ storyIds, was }) {
        await tests.idle();
        return Promise.all(
          storyIds.map(async (id): Promise<RunOutcome> => {
            const story = await storyOf(id);
            const facts = story ? Object.values(store.valid(id, await rev(story))) : [];
            const status = ran(facts);
            // The render's own word first: it says what a play function failed with.
            const failed = [...facts]
              .sort(
                (a, b) => Number(b.kind === defs.render.kind) - Number(a.kind === defs.render.kind),
              )
              .find((fact) => statusOf(fact) === 'error');
            return {
              id,
              ...(status && { status }),
              ...(was[id] && { was: was[id] }),
              ...(failed && { error: { kind: failed.kind, ...errorOf(failed) } }),
            };
          }),
        );
      },
      async changed() {
        touch('statuses');
        const stories: Changed[] = [];
        const never: StoryId[] = [];
        for (const entry of (await api.index()).entries.values()) {
          // What a change broke is a question about tests: a story that is not one (`!test`) may fail on purpose.
          if (entry.type !== 'story' || !isTest(entry)) continue;
          const kept = store.kept(entry.id);
          if (kept.length === 0) never.push(entry.id);
          else if (Object.keys(store.valid(entry.id, await rev(entry))).length === 0)
            stories.push({ id: entry.id, was: ran(kept)! });
        }
        return { stories, never };
      },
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
      // A preview file's tags are where the tags of its stories start.
      if (
        files.some(
          (file) =>
            stories.some((pattern) => path.matchesGlob(path.relative(root, file), pattern)) ||
            lastIndex?.previews.includes(file),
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
      // An answer that read a file as text reads it again.
      for (const file of files) if (read.has(file)) signal.bump(`file:${file}`);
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
        snippets.clear();
      }

      // A story whose revision is another one has no valid facts until it has run again, so no status either.
      const reached: StoryId[] = [];
      for (const entry of entries.values()) {
        if (entry.type !== 'story' || !stale(entry)) continue;
        reached.push(entry.id);
        signal.bump(`story:${entry.id}`);
        if (isTest(entry) && worst(store.kept(entry.id))) statusesChanged();
      }
      if (stale(null)) signal.bump('project');

      // Nothing runs because a file changed. A story that is on someone's screen runs again in that
      // tab; outside a tab it runs when someone asks, and in watch mode someone has.
      tests.reached(reached);
    },

    /** Under Vitest, where nothing watches the files: `file` is read again when the list is next asked for. */
    forget(file: string) {
      parsed.delete(file);
      index = undefined;
      known = undefined;
    },

    close() {
      tests.close();
      clearTimeout(statusesDue);
      store.flush();
    },
  };
}
