// The contracts of Storybook from scratch. Everything that crosses a runtime boundary is typed here,
// and nothing else is. Three runtimes import this file: the server (Node, inside the user's Vite),
// the manager (the top page) and the story page (a frame, the user's own React).
//
// Import it as `sb/contracts`, or by its path inside this package. It has no imports and only
// erasable syntax, so it loads as it is in Node, in Vite and in a browser build.
// The reasons are in ARCHITECTURE.md at the root. The checks are next to this file: `pnpm test`.
//
// SETTLED      sections 1 to 8. Builders code against these today.
// PROVISIONAL  section 9 (views, and how a view reads). Two spikes decide it: server components
//              with React Router as a library, and a route module plugin. Do not build on section 9
//              beyond what a piece already has; the change will be mechanical.

// ───────────────────────────── 1. Values ─────────────────────────────

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export type StoryId = string;
/** The id of one loaded story document. A new document has a new id; an in-place switch keeps it. */
export type DocId = string;

/**
 * One encoding for everything that crosses: URLs, reports, answers of reads.
 * It is JSON plus a few tags. `$date` and `$undefined` decode back to the real value.
 * `$fn`, `$jsx` and `$instance` are markers: the real value never leaves the story page.
 */
export type Opaque = { $fn: string } | { $jsx: string } | { $instance: string };

const isPlain = (value: object) => {
  const proto = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
};

export function encodeValue(value: unknown, depth = 0): Json {
  if (value === undefined) return { $undefined: true };
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : { $instance: String(value) };
  if (typeof value === 'bigint' || typeof value === 'symbol') return { $instance: String(value) };
  if (typeof value === 'function') return { $fn: value.name || 'anonymous' };
  if (value instanceof Date) return { $date: value.toISOString() };
  if (depth > 12) return { $instance: 'too deep' };
  if (Array.isArray(value)) return value.map((item) => encodeValue(item, depth + 1));
  const object = value as Record<string, unknown>;
  if ('$$typeof' in object) {
    const type = object.type as { displayName?: string; name?: string } | string | undefined;
    return { $jsx: typeof type === 'string' ? type : (type?.displayName ?? type?.name ?? 'element') };
  }
  if (!isPlain(object)) return { $instance: object.constructor?.name ?? 'object' };
  const out: { [key: string]: Json } = {};
  for (const [key, item] of Object.entries(object)) out[key] = encodeValue(item, depth + 1);
  // A user object that happens to have a `$` key is wrapped, so it is never read as a tag.
  return Object.keys(out).some((key) => key.startsWith('$')) ? { $escaped: out } : out;
}

export function decodeValue(json: Json): unknown {
  if (json === null || typeof json !== 'object') return json;
  if (Array.isArray(json)) return json.map(decodeValue);
  if (typeof json.$date === 'string') return new Date(json.$date);
  if (json.$undefined === true) return undefined;
  if (isOpaque(json)) return json;
  const source = (json.$escaped ?? json) as { [key: string]: Json };
  return Object.fromEntries(Object.entries(source).map(([key, item]) => [key, decodeValue(item)]));
}

export const isOpaque = (json: unknown): json is Opaque =>
  typeof json === 'object' && json !== null && ('$fn' in json || '$jsx' in json || '$instance' in json);

// ───────────────────── 2. Page state and the two URL formats ─────────────────────

/** Arg overrides: only what differs from the story's own args. Decoded values. */
export type Args = Record<string, unknown>;
export type Globals = Record<string, unknown>;

/**
 * The whole input of a story page. It is always a URL: the page reads it at load, and every later
 * change is a navigation to the next URL (section 3).
 */
export type PageState = { storyId: StoryId; args: Args; globals: Globals };

/**
 * What the top-level page owns. A global is session-wide. Addon state that belongs to one story and
 * is not for sharing (highlighted elements, the step the debugger stopped at) sits under that story.
 * The story page sees one `globals` object: the session's, with the story's on top.
 */
export type SessionState = {
  /** An id for this tab, made once. Nothing reads it yet; it is the seam for shared state later. */
  tab: string;
  globals: Globals;
  stories: Record<StoryId, { args: Args; globals: Globals }>;
};

export const pageStateFor = (session: SessionState, storyId: StoryId): PageState => ({
  storyId,
  args: session.stories[storyId]?.args ?? {},
  globals: { ...session.globals, ...session.stories[storyId]?.globals },
});

const ORIGIN = 'http://sb.invalid';
const record = (value: string | null): Record<string, unknown> => {
  if (!value) return {};
  try {
    const decoded = decodeValue(JSON.parse(value) as Json);
    return decoded && typeof decoded === 'object' && !Array.isArray(decoded) ? (decoded as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};
const setRecord = (search: URLSearchParams, name: string, value: Record<string, unknown>) => {
  if (Object.keys(value).length > 0) search.set(name, JSON.stringify(encodeValue(value)));
};
const withSearch = (path: string, search: URLSearchParams) => (search.size > 0 ? `${path}?${search}` : path);

/**
 * The story page: `<base>/preview/<storyId>/?args=<json>&globals=<json>`.
 * `base` has no trailing slash (`/__storybook` in dev, `` or a deploy path in a static build).
 * The trailing slash is part of the format: the page's entry module is found relative to it.
 */
export function storyPageUrl(base: string, state: PageState): string {
  const search = new URLSearchParams();
  setRecord(search, 'args', state.args);
  setRecord(search, 'globals', state.globals);
  return withSearch(`${base}/preview/${encodeURIComponent(state.storyId)}/`, search);
}

export function parseStoryPageUrl(base: string, href: string): PageState | null {
  const url = new URL(href, ORIGIN);
  const match = url.pathname.startsWith(`${base}/preview/`) && /^([^/]+)\/?$/.exec(url.pathname.slice(`${base}/preview/`.length));
  if (!match) return null;
  return { storyId: decodeURIComponent(match[1]), args: record(url.searchParams.get('args')), globals: record(url.searchParams.get('globals')) };
}

/**
 * The module of a story page, for any story page URL: `<page>/entry.js`.
 * Its default export is the CSF4 story object. Dev serves it through Vite; a static build writes it
 * as a file. Because it is derived from the URL, a page can load the next story without being told
 * where its code is.
 */
export function storyEntryUrl(pageHref: string): string {
  const url = new URL(pageHref, ORIGIN);
  const path = `${url.pathname.endsWith('/') ? url.pathname : `${url.pathname}/`}entry.js`;
  return url.origin === ORIGIN ? path : `${url.origin}${path}`;
}

/**
 * The manager. The path says what you look at, the query how you look at it.
 *   <base>/story/<storyId>?panel=<id>&args=<json>&globals=<json>
 *   <base>/docs/<docsId>?globals=<json>
 *   <base>/<anything else>            a settings page or an addon's page
 * A static build writes one HTML file per path. A file server cannot read a query, so a static
 * page is rendered for the bare path and applies its query after hydration.
 */
export type ManagerLocation =
  | { kind: 'story'; storyId: StoryId; panel?: string; args: Args; globals: Globals }
  | { kind: 'docs'; docsId: string; globals: Globals }
  | { kind: 'page'; path: string };

export function managerHref(base: string, location: ManagerLocation): string {
  if (location.kind === 'page') return `${base}${location.path.startsWith('/') ? '' : '/'}${location.path}`;
  const search = new URLSearchParams();
  if (location.kind === 'story' && location.panel) search.set('panel', location.panel);
  if (location.kind === 'story') setRecord(search, 'args', location.args);
  setRecord(search, 'globals', location.globals);
  const id = location.kind === 'story' ? location.storyId : location.docsId;
  return withSearch(`${base}/${location.kind}/${encodeURIComponent(id)}`, search);
}

export function parseManagerHref(base: string, href: string): ManagerLocation {
  const url = new URL(href, ORIGIN);
  const path = url.pathname.startsWith(base) ? url.pathname.slice(base.length) : url.pathname;
  const match = /^\/(story|docs)\/([^/]+)\/?$/.exec(path);
  if (!match) return { kind: 'page', path: path || '/' };
  const globals = record(url.searchParams.get('globals'));
  if (match[1] === 'docs') return { kind: 'docs', docsId: decodeURIComponent(match[2]), globals };
  return { kind: 'story', storyId: decodeURIComponent(match[2]), panel: url.searchParams.get('panel') ?? undefined, args: record(url.searchParams.get('args')), globals };
}

// ───────────────────────── 3. The story page protocol ─────────────────────────
//
// DOWN, host to story page: a navigation. There is no message.
//
//   The host replaces the frame's location with the next story page URL:
//       frame.contentWindow.location.replace(storyPageUrl(base, state))
//   The page listens to its own `navigate` event (Navigation API) and decides:
//     - it intercepts: the same document moves to the new URL. Same story, new args or globals:
//       render again. Another story: import `storyEntryUrl(destination)`, then run it.
//       The same URL again: run the story again (this is "rerun").
//       `event.signal` is the abort signal of the run it replaces.
//     - it does not intercept: the browser loads a fresh document. This is what happens when the
//       page's script is broken or not loaded, and always when host and page are on different origins.
//   So a fresh page is the fallback of the platform, not a second code path of ours.
//   A story that must not share a document (`parameters.isolate`), on either side of a switch:
//   the page calls `location.reload()` once the new URL is committed, which is a fresh document too.
//   Never set `iframe.src` for this: it adds an entry to the top page's history.
//   A story page that wants to change its own state when it has no host navigates itself:
//       navigation.navigate(url, { history: 'replace' })
//
// UP, story page to host: `window.parent.postMessage(message, '*')`.
//
//   Framed, the parent is the host and matches `event.source` to its frame.
//   Opened alone, `window.parent` is the page's own window, so a host that is not the manager
//   (the server's collector, a test runner, a visual test service) listens for `message` on the
//   page itself with a script it adds before load. It sees exactly what the manager sees.
//   A person who opens the page alone has no host; nothing listens and nothing is needed.

/** Which run of which story a message belongs to. A host keeps only the newest run of a frame. */
export type Run = {
  doc: DocId;
  /** Counts the runs inside this document, from 1. A switch in place or a rerun adds one. */
  run: number;
  storyId: StoryId;
  /** The story page URL the run was started with: its args and globals. */
  url: string;
};

export type KeyInfo = { key: string; code: string; alt: boolean; ctrl: boolean; meta: boolean; shift: boolean };

export type Up = { sb: 2 } & Run &
  (
    | { type: 'report'; kind: string; scope: ReportScope; mode: ReportMode; value: Json }
    /** The page asks its host for another page state: `updateArgs`, `updateGlobals`, a link to a story. */
    | { type: 'propose'; state: Partial<PageState>; history: 'replace' | 'push' }
    /** A key press outside an input, for the host's shortcuts. */
    | { type: 'key'; key: KeyInfo }
  );

/**
 * No message goes down today. If one is ever needed it is posted to the frame's window in this
 * shape, and a story page ignores a `type` it does not know.
 */
export type Down = { sb: 2; type: string };

export const isUp = (data: unknown): data is Up => typeof data === 'object' && data !== null && (data as { sb?: unknown }).sb === 2 && typeof (data as { type?: unknown }).type === 'string';

// The order of one run, which a story page must keep:
//   1. report `core/render` { phase: 'loading' }          first message of every run
//   2. import the entry; on failure report `core/render` { phase: 'failed', error } and stop
//   3. report `core/prepared` (and `core/project` once per document)
//   4. loaders, beforeEach, mount; report `core/render` { phase: 'rendered' }
//   5. play; report `core/render` { phase: 'played' } or { phase: 'failed' }
//   `core/height` whenever the height changes.
// The page starts with a small classic script that reports uncaught errors and failed module loads
// as `core/render` { phase: 'failed' }. A host that sees the frame's `load` and no message within
// two seconds treats the page as failed.
//
// Hot updates, in dev: a change that reaches the story's own module or the preview file runs the
// story again in place (a new `run`). A change accepted below it (a component, by Fast Refresh)
// renders again and does not run play again. An update Vite cannot apply reloads the page.

// ─────────────────────────────── 4. Reports ───────────────────────────────

/** A fact is replaced by the next one. A stream is appended to, and lives only in the tab. */
export type ReportMode = 'fact' | 'stream';
/** About one story, or about the project (the same whichever story ran). */
export type ReportScope = 'story' | 'project';

export type ReportDef<T> = { kind: string; mode: ReportMode; scope: ReportScope; readonly value?: T };

/** `kind` is `<addon id>/<name>`. An addon's manager and preview halves share the definition. */
export const defineReport = <T>(kind: string, options: { mode?: ReportMode; scope?: ReportScope } = {}): ReportDef<T> => ({
  kind,
  mode: options.mode ?? 'fact',
  scope: options.scope ?? 'story',
});

export type Status = 'pending' | 'success' | 'warning' | 'error';
/** Worst first. A story's status is the worst `status` among its facts. */
export const STATUS_ORDER: Status[] = ['error', 'warning', 'pending', 'success'];
/** Any fact may carry these. The sidebar and a panel's tab read nothing else of an addon's fact. */
export type FactFields = { status?: Status; count?: number };

export type ErrorInfo = { message: string; stack?: string };

export type RenderFact = FactFields & {
  phase: 'loading' | 'rendered' | 'played' | 'failed';
  /** Milliseconds from the start of the run. */
  ms?: number;
  error?: ErrorInfo;
};

/** The story as its own code composed it (CSF4 `story.composed`), encoded. */
export type Prepared = {
  name: string;
  /** The story's own args, before any override. */
  args: Record<string, Json>;
  /** As the code declared them. The server merges them with component meta (see `Story.argTypes`). */
  argTypes: Record<string, DeclaredArgType>;
  parameters: Record<string, Json>;
  tags: string[];
  /** Globals this story sets itself. A tool for one of these is locked. */
  globals: Record<string, Json>;
  hasPlay: boolean;
};

/** What only the preview file knows, and is the same for every story. */
export type ProjectFacts = {
  globalTypes: Record<string, { description?: string; toolbar?: Omit<Tool, 'global'> }>;
  initialGlobals: Record<string, Json>;
  parameters: Record<string, Json>;
};

export const reports = {
  render: defineReport<RenderFact>('core/render'),
  prepared: defineReport<Prepared>('core/prepared'),
  height: defineReport<{ height: number; width: number }>('core/height'),
  project: defineReport<ProjectFacts>('core/project', { scope: 'project' }),
};
// Kinds the built-in addons are expected to define, for orientation:
//   actions/calls        stream   one entry per call of an action
//   interactions/calls   stream   one entry per instrumented call or step
//   interactions/play    fact     { status, count }
//   a11y/result          fact     { status, count, violations }
//   test/result          fact     { status } written by a test run

/**
 * A fact as the server keeps it. Only runs the server itself started write these: its collector
 * (a background browser, the one the static build has) and a test run. A tab's reports stay in the tab.
 */
export type ServerReport<T = Json> = {
  kind: string;
  /** `null` for a project fact. */
  storyId: StoryId | null;
  value: T;
  at: number;
  by: 'collector' | 'test';
  /** The source revision the run saw. See `Story.rev`. */
  rev: string;
};

// Validity. A server report is valid while its `rev` equals the story's current revision.
// The revision of a story changes when any module its story file reaches changes; the server reads
// that from Vite's client module graph (the importers of the changed file), so it runs no user code.
// An invalid report is never served. A read that needs it asks the collector and waits a short
// time (`COLLECT_WAIT_MS`); past that it answers without, and the tab fills the value in.
// In a static build every report was collected from that build, so all are valid.
export const COLLECT_WAIT_MS = 400;

// What a tab shows for a story: the reports of a frame it has open for that story, newest run only;
// for every other story, and for kinds that frame has not reported, the server's.

// ───────────────────────────── 5. Source data ─────────────────────────────

export type ComponentRef = { file: string; exportName: string; name: string };

/** The list. Read from source text; runs no user code. Titles, names and tags must be literals. */
export type StoryEntry = {
  type: 'story';
  id: StoryId;
  title: string;
  name: string;
  /** Root-relative, as a browser imports it: `/src/Button.stories.tsx`. */
  importPath: string;
  exportName: string;
  componentId: string;
  /** Tags of the story and its meta, from the text, plus the project's from the plugin options. */
  tags: string[];
  component?: ComponentRef;
};
export type DocsEntry = { type: 'docs'; id: string; title: string; name: string; importPath: string; tags: string[]; /** A generated page: the component it documents. */ of?: string };

/**
 * A docs page is MDX. Markdown and docs blocks are rendered by the manager, as data. Every other
 * piece of JSX is the author's own code, so it is an inline story: an unnamed story made from that
 * piece, shown in a story frame like any other. Neighbouring pieces are one inline story.
 * An inline story is a `StoryEntry` with this tag. It is in the index, so the collector measures
 * it, and the sidebar leaves it out.
 */
export const INLINE_TAG = 'inline';
export const inlineStoryId = (docsId: string, n: number): StoryId => `${docsId}--inline-${n}`;
export type IndexEntry = StoryEntry | DocsEntry;
/** In sidebar order (the `order` plugin option). */
export type Index = { entries: IndexEntry[] };

export type Prop = { name: string; description: string; required: boolean; type: string; kind: string; options?: string[]; defaultValue?: string };
export type ComponentMeta = { ref: ComponentRef; description: string; props: Prop[] };

export type ControlType = 'boolean' | 'text' | 'number' | 'range' | 'color' | 'date' | 'object' | 'file' | 'radio' | 'inline-radio' | 'check' | 'inline-check' | 'select' | 'multi-select';
export type Control = { type: ControlType; min?: number; max?: number; step?: number; accept?: string; presetColors?: string[]; labels?: Record<string, string> };
export type Condition = { arg?: string; global?: string; exists?: boolean; truthy?: boolean; eq?: Json; neq?: Json };

/** An argType as story code writes it. Everything is optional. */
export type DeclaredArgType = {
  name?: string;
  description?: string;
  control?: false | ControlType | Control;
  /** With `mapping` in the story, these are the keys; the mapped values stay in the story page. */
  options?: Json[];
  table?: { category?: string; subcategory?: string; disable?: boolean; type?: { summary?: string }; defaultValue?: { summary?: string } };
  if?: Condition;
};

/** An argType as a panel shows it: one row. */
export type ArgType = {
  name: string;
  description: string;
  required: boolean;
  /** The type as written, for display. */
  type: string;
  defaultValue?: string;
  /** `false`: shown without a control (a function, an opaque value, or switched off). */
  control: false | Control;
  options?: Json[];
  category?: string;
  subcategory?: string;
  if?: Condition;
};

/**
 * The one place argTypes are merged, on the server, inside `Sb.story()`:
 * a row per prop of the component, a row per extra arg, the declared argType on top, and the
 * control inferred from the prop's kind when the code names none. Panels, docs blocks and tools
 * all read the result; none of them merges again.
 */
export type MergeArgTypes = (meta: ComponentMeta | undefined, prepared: Prepared | undefined) => Record<string, ArgType>;

export type Story = StoryEntry & {
  /** The source revision: changes when a module this story reaches changes. */
  rev: string;
  /** `storyPageUrl` without a query. */
  page: string;
  /** From a valid `core/prepared`. Absent: no run has reported for this revision yet. */
  prepared?: Prepared;
  argTypes: Record<string, ArgType>;
  /** Valid facts by kind. Streams are never here. */
  reports: Record<string, ServerReport>;
  status?: Status;
  source?: { file: string; line: number };
};

/** A tool: something in the toolbar that sets a global. No `items` means on and off. */
export type Tool = {
  global: string;
  title: string;
  icon?: string;
  keys?: string;
  items?: { value: Json; title: string; icon?: string }[];
  /** Show the chosen item's title in the toolbar. */
  dynamicTitle?: boolean;
};

export type Project = {
  /** From a valid `core/project`. Absent: no story has run for this revision of the preview file. */
  facts?: ProjectFacts;
  /** The toolbar: tools of the addons, then those of `globalTypes`. One list, one shape. */
  tools: Tool[];
  rev: string;
};

// ───────────────────────────── 6. The change signal ─────────────────────────────

/**
 *   index              the list changed
 *   project            the preview file's revision or the project fact changed
 *   story:<id>         that story's revision, or one of its server reports, changed
 *   component:<file>   the meta of a component in that file changed
 *   read:<name>        an addon called `sb.stale(name)`
 *   link               the manager itself was linked again: reload the page
 */
export type ChangeKey = 'index' | 'project' | 'link' | `story:${string}` | `component:${string}` | `read:${string}`;

/** Sent to every open manager (server-sent events on `<base>/_events`). */
export type ChangeSignal = {
  /** One per server start. A manager that sees another epoch than its page's asks for everything again. */
  epoch: string;
  key: ChangeKey;
  /** Counts up per key. */
  version: number;
};

/**
 * Every answer of a read says what it was computed from. A manager asks again when a signal has a
 * higher version for one of these keys, and never otherwise. Core reads carry:
 *   index()     index
 *   story(id)   story:<id>, project, and component:<file> when it has a component
 *   project()   project
 * A read of an addon carries the keys of the core reads it called, plus read:<its name>.
 */
export type Answer<T> = { value: T; epoch: string; keys: Partial<Record<ChangeKey, number>> };

// ───────────────────────────── 7. The server ─────────────────────────────

/** What a read or a write is handed. */
export type Sb = {
  /** False in a static build: no writes, no collector after the build. */
  live: boolean;
  index(): Promise<Index>;
  story(id: StoryId): Promise<Story>;
  project(): Promise<Project>;
  component(ref: ComponentRef): Promise<ComponentMeta | undefined>;
  /** Run these stories in the server's browser and keep what they report. Resolves when done. */
  collect(storyIds: StoryId[]): Promise<void>;
  /** For a run the server started itself (a test run). `storyId` null for a project fact. */
  report<T>(def: ReportDef<T>, storyId: StoryId | null, value: T): void;
  stale(readName: string): void;
};

/** Names are `<addon id>/<name>`. JSON in, JSON out. Agents and a CLI call the same names. */
export type Read<Input = Json, Output = Json> = (input: Input, sb: Sb) => Output | Promise<Output>;
export type Write<Input = Json, Output = Json> = (input: Input, sb: Sb) => Output | Promise<Output>;
/** The default export of an addon's server module. */
export type ServerPart = { reads?: Record<string, Read<any, any>>; writes?: Record<string, Write<any, any>> };

/**
 * `POST <base>/_api/<name>` with the input as JSON. Dev only: in a static build a write is not
 * available and the UI hides what needs it. Pending state is the caller's own React transition.
 */
export type WriteResult<Output = Json> = { ok: true; value: Output } | { ok: false; error: { message: string; code?: string } };

// ─────────────────────── 8. What is declared in Node ───────────────────────
//
// The rule: what the manager shows without running a story is declared in Node, as data.
// An addon's manifest and the plugin's options are the two places.

export type ModulePath = string;

/** An addon's `addon.ts`. Its preview half is not listed: the user's preview file imports it (CSF4). */
export type Addon = {
  id: string;
  server?: ModulePath;
  tools?: Tool[];
  commands?: Command[];
  /** PROVISIONAL, see section 9. */
  views?: View[];
  /** Vite plugins for the user's own graph (the story pages). The manager's graph takes none. */
  vite?: unknown[];
  /** The export the user's preview file must import. The plugin warns when it is missing. */
  preview?: string;
};

/** A menu entry or a shortcut. The label is data, so a menu renders before any addon code loads. */
export type Command = {
  id: string;
  title: string;
  icon?: string;
  keys?: string;
  where: ('story-menu' | 'toolbar' | 'settings-menu')[];
  /** A module of the manager, loaded on first use. Its default export is a `CommandRun`. */
  run: ModulePath;
};
/** What the place gives: the story or docs page the command was invoked on, if any. */
export type CommandInput = { storyId?: StoryId; docsId?: string };
export type CommandContext = {
  input: CommandInput;
  write<Output = Json>(name: string, input?: Json): Promise<WriteResult<Output>>;
  go(location: ManagerLocation): void;
  setGlobal(key: string, value: unknown): void;
  setArgs(storyId: StoryId, patch: Args): void;
  notify(notice: { title: string; body?: string; status?: Status }): void;
};
export type CommandRun = (context: CommandContext) => void | Promise<void>;

export type Order = (string | Order)[] | ((a: IndexEntry, b: IndexEntry) => number);

/** `storybook(options)` in the user's `vite.config.ts`. */
export type StorybookOptions = {
  stories?: string[];
  addons?: string[];
  base?: string;
  outDir?: string;
  /** Sidebar order. It was `parameters.options.storySort` in the preview file. */
  order?: Order;
  brand?: { title?: string; url?: string; image?: string };
  /** Tags every story starts with. */
  tags?: string[];
  /** The background browser that fills the report cache. Default: on when Chrome is found. */
  collector?: boolean | { concurrency?: number };
};

/** What preview code calls. `sb/preview` implements it over section 3. */
export type PreviewChannel = {
  report<T>(def: ReportDef<T>, value: T): void;
  propose(state: Partial<PageState>, options?: { history?: 'replace' | 'push' }): void;
  /** The current page state, and every later one. For code that is not a decorator. */
  state(): PageState;
  onState(listener: (state: PageState) => void): () => void;
};

// ─────────────────────────── 9. PROVISIONAL: views ───────────────────────────
//
// A view is a component of an addon at a named place. Its shape, and how it gets server data,
// wait for the two spikes. What is fixed already: the places, and what a place hands a view's read.

export type ViewInput = { storyId?: StoryId; docsId?: string; params: Record<string, string> };

export type View = { component: ModulePath; read?: string } & (
  | { page: string } // a path under <base>; its read gets `params`
  | { panel: string; title: string } // its read gets `storyId`
  | { slot: 'toolbar' | 'sidebar' } // toolbar: `storyId`; sidebar: nothing
  /** A docs block: the element name an MDX author uses. Its props are data; its read gets `docsId`. */
  | { block: string }
);
// A read with any other input cannot be frozen into a static build, so it is live only.

/** The manager's hooks as they stand. Names and shapes may change with the spikes. */
export type ManagerHooks = {
  useRead<T>(name?: string, input?: Json): T;
  useWrite<Output = Json>(name: string): (input?: Json) => Promise<WriteResult<Output>>;
  useArgs(storyId?: StoryId): [Args, (patch: Args) => void];
  /** Session-wide, and in the manager's URL. */
  useGlobal<T>(key: string): [T | undefined, (value: T | undefined) => void];
  /** For one story, and not in the manager's URL. */
  useStoryGlobal<T>(key: string, storyId?: StoryId): [T | undefined, (value: T | undefined) => void];
  /** A fact: its latest value. A stream: every entry of the newest run. */
  useReport<T>(def: ReportDef<T>, storyId?: StoryId): T | undefined;
};
