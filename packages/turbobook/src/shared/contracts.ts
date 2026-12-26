// The contracts of Turbobook. Everything that crosses a runtime boundary is typed here,
// and nothing else is. Three runtimes import this file: the server (Node, inside the user's Vite),
// the manager (the top page) and the story page (a frame, the user's own React).
//
// Import it as `turbobook/contracts`, or by its path inside this package. It imports one type (Hono's
// app, which an addon's endpoints are) and has only erasable syntax, so it loads as it is in Node, in
// Vite and in a browser build.
// The explanation is the README at the root; the design it came from is docs/history/architecture-v2.md. The checks are next to this file: `pnpm test`.
//
// Sections 1 to 8 are settled: builders code against these today. How the manager reads the server
// is not a shape of our own any more, so it is not in this file: an endpoint is a route of a Hono
// app, the manager calls it through Hono's typed client, and TanStack Query keeps the answer.
// Section 7 says what an endpoint is handed, and section 8 how an addon declares its part.

import type { Hono } from 'hono';

// ───────────────────────────── 1. Values ─────────────────────────────

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
/** JSON that `encodeValue` made: it may hold tags, and `decodeValue` gives the value back. A name, not a check. */
export type Encoded = Json;

export type StoryId = string;
/** The id of one loaded story document. A new document has a new id; an in-place switch keeps it. */
export type DocId = string;

/**
 * One encoding for everything that crosses: URLs, reports, answers of reads.
 * It is JSON plus a few tags. `$date` and `$undefined` decode back to the real value.
 * `$fn`, `$jsx`, `$element` and `$instance` are markers: the real value never leaves the story page.
 * `$element` is an element of the page, as a selector would name it: `button#save.primary`.
 * `$fn` is the name of a function, and of a spy the name it was given. `$instance` is the name of a
 * class, or the value as it is written when it has no class worth naming: `/subscribe/i`, `NaN`, `10n`.
 */
export type Opaque =
  | { $fn: string }
  | { $jsx: string }
  | { $element: string }
  | { $instance: string };

const isPlain = (value: object) => {
  const proto = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
};

const named = (name: unknown, fallback: string) =>
  typeof name === 'string' && name ? name : fallback;

export function encodeValue(value: unknown): Encoded {
  // It does not throw: what a story hands a report is not checked first. A value that cannot be
  // looked at is a marker: `Storage.prototype`, whose `length` throws when it is read, a getter of
  // the user's own, a proxy that was revoked.
  // Three things end a walk early, each with a marker in place of the value:
  //   a cycle       the arrays and objects the walk is inside of are kept; meeting one again is a cycle
  //   depth         past 12 levels
  //   size          past 10,000 arrays and objects. Objects that point at each other (twelve users
  //                 who are each other's friends) have no end of paths, though each path has one.
  // An object that is merely used twice is encoded twice: that is what it is.
  const inside = new Set<object>();
  let room = 10_000;
  const unreadable = (value: unknown): Json => {
    try {
      return {
        $instance: named(
          (value as { constructor?: { name?: unknown } }).constructor?.name,
          'object',
        ),
      };
    } catch {
      return { $instance: 'object' };
    }
  };
  const encode = (value: unknown): Json => {
    try {
      return walk(value);
    } catch {
      return unreadable(value);
    }
  };
  const walk = (value: unknown): Json => {
    if (value === undefined) return { $undefined: true };
    if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
    if (typeof value === 'number')
      return Number.isFinite(value) ? value : { $instance: String(value) };
    if (typeof value === 'bigint' || typeof value === 'symbol') return { $instance: String(value) };
    if (typeof value === 'function') {
      // A spy is named by the name it was given (`onSave`, after its arg), which is not the name of the function it is.
      const mock = (value as { getMockName?: unknown }).getMockName;
      return {
        $fn: named(
          typeof mock === 'function' ? mock.call(value) : value.name,
          named(value.name, 'anonymous'),
        ),
      };
    }
    // A date that is not a moment in time stays a date: it decodes to an invalid date again.
    if (value instanceof Date)
      return { $date: Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString() };
    // A pattern is named by how it is written: what a query looked for is `/subscribe/i`, not "a RegExp".
    if (value instanceof RegExp) return { $instance: String(value) };
    // Only a page has elements. What a play function clicked on is the most common argument of a step.
    if (typeof Element === 'function' && value instanceof Element) {
      return {
        $element: [
          value.localName,
          value.id && `#${value.id}`,
          ...[...value.classList].map((name) => `.${name}`),
        ]
          .filter(Boolean)
          .join(''),
      };
    }
    if (!Array.isArray(value)) {
      const object = value as Record<string, unknown>;
      // An element of a renderer: React's (`$$typeof`) or Vue's (`__v_isVNode`). The one place the core knows both.
      if ('$$typeof' in object || '__v_isVNode' in object) {
        const type = object.type as
          | { displayName?: unknown; name?: unknown; __name?: unknown }
          | string
          | undefined;
        return {
          $jsx:
            typeof type === 'string'
              ? type
              : named(type?.displayName, named(type?.name, named(type?.__name, 'element'))),
        };
      }
      if (!isPlain(object)) return { $instance: named(object.constructor?.name, 'object') };
    }
    if (inside.has(value)) return { $instance: 'circular' };
    if (inside.size > 12) return { $instance: 'too deep' };
    if (room-- <= 0) return { $instance: 'too large' };
    inside.add(value);
    try {
      if (Array.isArray(value)) return value.map(encode);
      // `fromEntries` and not assignment: a key named `__proto__` is a key like any other.
      const out: { [key: string]: Json } = Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, encode(item)]),
      );
      // A user object that happens to have a `$` key is wrapped, so it is never read as a tag.
      return Object.keys(out).some((key) => key.startsWith('$')) ? { $escaped: out } : out;
    } finally {
      inside.delete(value);
    }
  };
  return encode(value);
}

export function decodeValue(json: Encoded): unknown {
  if (json === null || typeof json !== 'object') return json;
  if (Array.isArray(json)) return json.map(decodeValue);
  if (typeof json.$date === 'string') return new Date(json.$date);
  if (json.$undefined === true) return undefined;
  if (isOpaque(json)) return json;
  const source = (json.$escaped ?? json) as { [key: string]: Json };
  return Object.fromEntries(Object.entries(source).map(([key, item]) => [key, decodeValue(item)]));
}

export const isOpaque = (json: unknown): json is Opaque =>
  typeof json === 'object' &&
  json !== null &&
  ('$fn' in json || '$jsx' in json || '$element' in json || '$instance' in json);

// ───────────────────── 2. Page state and the two URL formats ─────────────────────

/**
 * Arg overrides: only what differs from the story's own args. Decoded values. `undefined` is a
 * value like any other, so the overrides of a story are always given whole, on every crossing:
 * leaving a key out is the only way to drop it, and `{}` is "reset". A helper inside one runtime
 * may take a patch (`useArgs`): it merges with the overrides at hand and gives the whole.
 */
export type Args = Record<string, unknown>;
/** Decoded values. A global is changed by key, and `undefined` takes the key out. */
export type Globals = Record<string, unknown>;

/**
 * The whole input of a story page. It is always a URL: the page reads it at load, and every later
 * change is a navigation to the next URL (section 3).
 */
export type PageState = { storyId: StoryId; args: Args; globals: Globals };

/**
 * What the top-level page owns. A global is session-wide. Addon state that belongs to one story and
 * is not for sharing (highlighted elements, the step the debugger stopped at) sits under that story.
 * The story in the canvas sees one `globals` object: the session's, with the story's on top.
 * A story's own globals are in no URL of the manager and in no link to the story, and they last
 * while that story is the one that is open.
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

const ORIGIN = 'http://turbobook.invalid';
// The parsers below never throw: an href that is not a URL, or an id with a broken percent escape,
// is simply not what was asked for.
const decodePart = (part: string): string | null => {
  try {
    return decodeURIComponent(part);
  } catch {
    return null;
  }
};
const record = (value: string | null): Record<string, unknown> => {
  if (!value) return {};
  try {
    const json = JSON.parse(value) as Json;
    const decoded = decodeValue(json);
    // A record is a plain object: not a list, and not one tagged value such as a date or a marker.
    return decoded && typeof decoded === 'object' && isPlain(decoded) && !isOpaque(json)
      ? (decoded as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
};
const setRecord = (search: URLSearchParams, name: string, value: Record<string, unknown>) => {
  if (Object.keys(value).length > 0) search.set(name, JSON.stringify(encodeValue(value)));
};
const withSearch = (path: string, search: URLSearchParams) =>
  search.size > 0 ? `${path}?${search}` : path;

/**
 * The story page: `<base>/preview/<storyId>/?args=<json>&globals=<json>`.
 * `base` has no trailing slash (`/__turbobook` in dev, `` or a deploy path in a static build).
 * The trailing slash is part of the format: the page's entry module is found relative to it.
 * A limit to know: args are in the URL, and a fresh page asks the server for it. Node refuses a
 * request whose headers pass 16 KB, which an object arg of about 200 small rows reaches.
 */
export function storyPageUrl(base: string, state: PageState): string {
  const search = new URLSearchParams();
  setRecord(search, 'args', state.args);
  setRecord(search, 'globals', state.globals);
  return withSearch(`${base}/preview/${encodeURIComponent(state.storyId)}/`, search);
}

/** `null`: not a story page URL under this base. */
export function parseStoryPageUrl(base: string, href: string): PageState | null {
  const url = URL.parse(href, ORIGIN);
  const match = url?.pathname.startsWith(`${base}/preview/`)
    ? /^([^/]+)\/?$/.exec(url.pathname.slice(`${base}/preview/`.length))
    : null;
  const storyId = match ? decodePart(match[1]) : null;
  if (!url || storyId === null) return null;
  return {
    storyId,
    args: record(url.searchParams.get('args')),
    globals: record(url.searchParams.get('globals')),
  };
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
 * The manager. The path says which document; the query is that document's input, and every
 * parameter of it has exactly one reader.
 *   <base>/story/<storyId>?panel=<name>&args=<json>&globals=<json>
 *   <base>/docs/<docsId>?globals=<json>
 *   <base>/<anything else>?globals=<json>     a settings page or an addon's page
 * A path comes from a list a build knows: the stories, the docs pages, the pages without a
 * parameter. So a static build writes one HTML file per path, and only those, and `404.html` for
 * every other address. A parameter of the query belongs to whoever acts on it, and a change of it
 * reaches only that reader:
 *   panel      the story's page: which panel is open. The first one when it is not said.
 *   args       the session, which gives them to the story
 *   globals    the session, which gives them to the story and to the toolbar
 * A dev server renders the page for the whole URL. A file server cannot read a query, so a static
 * page is rendered for the bare path, and applies its query when it has come to life.
 */
type StoryPlace = { kind: 'story'; storyId: StoryId; panel?: string };
/** A page's `path` is a path only. Its other parameters are its own and are not part of a place. */
type OtherPlace = { kind: 'docs'; docsId: string } | { kind: 'page'; path: string };
/** Where you are, without the session's part. Code that sends the manager somewhere names a place. */
export type Place = StoryPlace | OtherPlace;
/**
 * A place with the session's part of its URL: the globals, and for a story its args. The globals
 * are the session's, so every location has them: the toolbar is on every page.
 */
export type ManagerLocation = { globals: Globals } & ((StoryPlace & { args: Args }) | OtherPlace);

export function managerHref(base: string, location: ManagerLocation): string {
  const search = new URLSearchParams();
  if (location.kind === 'story' && location.panel) search.set('panel', location.panel);
  if (location.kind === 'story') setRecord(search, 'args', location.args);
  setRecord(search, 'globals', location.globals);
  if (location.kind === 'page')
    return withSearch(`${base}${location.path.startsWith('/') ? '' : '/'}${location.path}`, search);
  const id = location.kind === 'story' ? location.storyId : location.docsId;
  return withSearch(`${base}/${location.kind}/${encodeURIComponent(id)}`, search);
}

/** `null`: not a URL of this manager, because it is not under the base. */
export function parseManagerHref(base: string, href: string): ManagerLocation | null {
  const url = URL.parse(href, ORIGIN);
  if (!url || !(url.pathname === base || url.pathname.startsWith(`${base}/`))) return null;
  const path = url.pathname.slice(base.length) || '/';
  const globals = record(url.searchParams.get('globals'));
  const match = /^\/(story|docs)\/([^/]+)\/?$/.exec(path);
  const id = match ? decodePart(match[2]) : null;
  if (!match || id === null) return { kind: 'page', path, globals };
  if (match[1] === 'docs') return { kind: 'docs', docsId: id, globals };
  return {
    kind: 'story',
    storyId: id,
    panel: url.searchParams.get('panel') ?? undefined,
    args: record(url.searchParams.get('args')),
    globals,
  };
}

// Writing either URL is a navigation of a window, and a browser limits those per window.
// Measured in Chrome 158 and WebKit 27.2, 4 December 2026:
//   a frame, through the Navigation API    200 in 10 s in both. Past that `location.replace` does
//                                          nothing, and `navigation.navigate` rejects its two promises.
//   the top page, through `history`        Chrome: 200 in 10 s, the rest dropped silently
//                                          WebKit: 100 in 10 s, then every call throws a SecurityError
// A dropped navigation is not made up for: the window stays on the old URL until the next one.
// The limit is the window's, not the writer's: everything that navigates one window counts
// together. Every frame has a limit of its own.
//
// So nobody writes a URL once per input event, and what can repeat goes through one place per window:
//   a frame               its frame component: at most one navigation per `FRAME_GAP_MS`
//   the manager's URL     the session: at most one write per `MANAGER_GAP_MS`. A control, and a
//                         shortcut that repeats while its key is held, both write through it.
// In both, the last one is always sent. A click on a link is not something that repeats.
// What has to move faster than a gap (the text in a control while it is typed, a slider's thumb)
// is the session's state in the tab. Controls and frames read that state, and both URLs follow it:
// a frame that was fed from the manager's URL would get 8 updates a second, not 15.
/** A story frame: 15 navigations a second. */
export const FRAME_GAP_MS = 66;
/** The manager's own URL: 8 writes a second, under WebKit's 10. */
export const MANAGER_GAP_MS = 125;

// ───────────────────────── 3. The story page protocol ─────────────────────────
//
// DOWN, host to story page: a navigation that the host marks. There is no message.
//
//   The host, for another page state:
//       try { quiet(frame.contentWindow.navigation.navigate(url, { history: 'replace', info: { turbobook: 2 } })) }
//       catch { frame.contentWindow.location.replace(url) }
//   and to run the story again as it is ("rerun"):
//       try { quiet(frame.contentWindow.navigation.reload({ info: { turbobook: 2 } })) }
//       catch { frame.contentWindow.location.replace(url) }
//   `quiet` catches the two promises of the result, `committed` and `finished`. They reject when a
//   later navigation overtakes this one, which is how it is meant to end, and an uncaught rejection
//   is reported in the story page's window, where it would look like an error of the story.
//   The `catch` is a frame on another origin, or a browser without the Navigation API: a fresh page.
//   At most one navigation per `FRAME_GAP_MS` (section 2). In one gap the last state wins, and a
//   rerun asked for in that gap follows it one gap later.
//
//   The page takes a navigation that carries the mark, and no other:
//       navigation.addEventListener('navigate', (event) => {
//         if (!event.canIntercept || event.info?.turbobook !== 2) return;
//         event.intercept({ focusReset: 'manual', scroll: 'manual', handler });
//       });
//   What the handler does, in this order:
//     - `event.navigationType` is `reload`: run the story again with the state the page has. A new run.
//     - another story: import `storyEntryUrl(destination)`, then run it. A new run.
//     - the run it has had failed: run again with the state it is given. A new run; a failed
//       run has nothing to render again.
//     - other args or globals: render again. Not a new run; play does not run again.
//     - the page state it already has: nothing. Sending a URL twice is not a rerun.
//   A new run aborts the one it replaces with a signal of the page's own. Not `event.signal`: that
//   one belongs to the navigation, so the story's own `history.pushState` aborts it too.
//   `focusReset` and `scroll` are `manual` because the defaults move a scrolled story to the top and
//   take the focus out of an input on every change of an arg.
//
//   A navigation without the mark is the story's own and stays the browser's: `history.pushState`,
//   a link to `#section`, a form, and `location.reload()`, which is also Vite's full reload.
//   So that is how a host opens another page of a whole app: `frame.contentWindow.location.assign(url)`,
//   which is to the app what a click on a link is. The app then says where it is (`core/address`).
//   A marked navigation that the page does not take loads a fresh document. That is what happens
//   when the page's script is broken or not loaded yet, and always when host and page are on
//   different origins. So a fresh page is the fallback of the platform, not a second code path of ours.
//   A story that must not share a document (`parameters.isolate`), on either side of a switch:
//   the page calls `location.reload()` once the new URL is committed. It has no mark, so it is a
//   fresh document. The same when the story was made with another preview file than the one before
//   it: a document holds the stories of one preview file.
//   Never set `iframe.src` for any of this: it adds an entry to the top page's history.
//   A story page that has no host navigates itself in the same two ways, with the same mark:
//       navigation.navigate(url, { history, info: { turbobook: 2 } })      navigation.reload({ info: { turbobook: 2 } })
//
// UP, story page to host: `window.parent.postMessage(message, '*')`.
//
//   Framed, the parent is the host and matches `event.source` to its frame.
//   Opened alone, `window.parent` is the page's own window, so a host that opens the page as a tab
//   (a visual test service) listens for `message` on the page itself with a script it adds before
//   load. It sees exactly what the manager sees. A test in Vitest opens no story page: it calls
//   the story's own run in its own page, and hears the same messages there (`hearAs`).
//   A person who opens the page alone has no host; nothing listens and nothing is needed.

/** Which run of which story a message belongs to. A host keeps only the newest run of a frame. */
export type Run = {
  doc: DocId;
  /** Counts the runs inside this document, from 1. A switch to another story or a rerun adds one. A render in place does not. */
  run: number;
  storyId: StoryId;
};

export type KeyInfo = {
  key: string;
  code: string;
  alt: boolean;
  ctrl: boolean;
  meta: boolean;
  shift: boolean;
};

export type Up = { turbobook: 2 } & Run &
  (
    | { type: 'report'; kind: string; mode: ReportMode; value: Json }
    /**
     * A link to another story (`showStory`): the one thing a page asks of its host, which answers
     * by navigating it, with an entry in its history. Its args and globals are the session's. A
     * page never asks for args or globals: the manager owns them, and is their one writer.
     */
    | { type: 'show'; to: StoryId }
    /** A key press outside an input, for the host's shortcuts. A host hears it only from a frame it holds. */
    | { type: 'key'; key: KeyInfo }
  );

/**
 * Tells a message of a story page from anyone else's `postMessage`: this version, a whole envelope
 * and a type this file knows. A host ignores everything else. It does not check what the message
 * carries: a page of this version sends that right, or has a bug that a check here would hide.
 */
export const isUp = (data: unknown): data is Up => {
  const { turbobook, doc, run, storyId, type } = (
    typeof data === 'object' && data !== null ? data : {}
  ) as Record<string, unknown>;
  return (
    turbobook === 2 &&
    typeof doc === 'string' &&
    Number.isInteger(run) &&
    typeof storyId === 'string' &&
    (type === 'report' || type === 'show' || type === 'key')
  );
};

// The order of one run, which a story page must keep:
//   1. report `core/render` { phase: 'loading' }          first message of every run
//   2. import the entry; on failure report `core/render` { phase: 'failed', error } and stop
//   3. report `core/prepared`
//   4. loaders, beforeEach, mount; report `core/render` { phase: 'rendered' }
//      A play function that takes `mount` is called first, and the story is shown when it calls it.
//   5. the story's test: play, then the `afterEach` hooks that take a tool of the play context.
//      What they do is the stream `core/steps`, as it happens. When the test is over, report
//      `core/test`: how it went, and its steps as one list. A story without a test reports neither.
//   6. the `afterEach` hooks that take no tool. An addon's check of the story is one of these
//      (`a11y/result`), and reports a fact of its own.
//   7. report `core/render` { phase: 'played' } or { phase: 'failed' }, with `during: 'play'` when
//      it was the test that failed. This is the last word of a run: a host waits for it.
//   `core/height` whenever the height changes, or the size of the window.
//   `core/address`, of a whole app alone: before `rendered`, and after every navigation of the app.
//   A render in place (the same story, other args or globals) reports nothing of its own, unless
//   it throws: then `core/render` { phase: 'failed' }. A host that has to know what is on screen
//   loads a fresh page for that state.
// The page starts with a small classic script that reports uncaught errors and failed module loads
// as `core/render` { phase: 'failed' }. A host that sees the frame's `load` and no message within
// two seconds sends its URL once more, with `location.replace(url)`. Silent again, the page has
// failed. The once more is for a story that pushed a path of its own before a full reload: the
// frame then loaded the app's page at that path, not the story page.
//
// Hot updates, in dev: a change that reaches the story's own module or the preview file runs the
// story again in place (a new `run`). A change accepted below it (a component, by Fast Refresh)
// renders again and does not run play again. An update Vite cannot apply reloads the page.

// ─────────────────────────────── 4. Reports ───────────────────────────────

/** A fact is replaced by the next one. A stream is appended to, and lives only in the tab. */
export type ReportMode = 'fact' | 'stream';

/** Every report is about the story whose run made it. */
export type ReportDef<T> = {
  kind: string;
  mode: ReportMode;
  readonly value?: T;
};

/**
 * `kind` is `<addon id>/<name>`: a report starts with the name of the addon that makes it, and
 * `core/` is the core's own. An addon's manager and preview halves share the definition.
 */
export const defineReport = <T>(
  kind: string,
  options: { mode?: ReportMode } = {},
): ReportDef<T> => ({
  kind,
  mode: options.mode ?? 'fact',
});

export type Status = 'pending' | 'success' | 'warning' | 'error';
/** Worst first. A story's status is the worst `status` among its facts. It is read from `status` and from nothing else. */
export const STATUS_ORDER: Status[] = ['error', 'warning', 'pending', 'success'];
/** Any fact may carry these. The sidebar and a panel's tab read nothing else of an addon's fact. */
export type FactFields = { status?: Status; count?: number };

/**
 * Where in the author's code. `file` is as a browser imports it from the dev server: root-relative
 * (`/src/Button.stories.tsx`), or `/@fs/…` for a file outside the root. `line` and `column` count from 1.
 */
export type SourceLocation = { file: string; line: number; column: number };
/** `at`: the place in the author's own code that the error came from, when the page could tell. */
export type ErrorInfo = { message: string; stack?: string; at?: SourceLocation };

/** `failed` always comes with `status: 'error'`. No other phase sets a status: a story that merely rendered has none. */
export type RenderFact = FactFields & {
  phase: 'loading' | 'rendered' | 'played' | 'failed';
  /** Milliseconds from the start of the run. */
  ms?: number;
  error?: ErrorInfo;
  /**
   * With `failed`: what failed is the story's test. Its play function or an `afterEach` threw.
   * Without it the story itself failed: it did not load, it threw while rendering, or it threw
   * something nobody caught.
   */
  during?: 'play';
};

/** What a step is: what was called, with what, and in which group. */
type StepCall = {
  /** Counts the steps of one run in the order they started, from 1. */
  id: number;
  /**
   * What was called: `userEvent.click`, `canvas.findByRole`, `expect.not.toHaveTextContent`, `mount`,
   * `waitFor`, `spyOn`. Two names are groups, with the steps that happened in them as their
   * children: `step`, which the author named with its first argument, and `afterEach`, the hooks
   * after the play function.
   */
  name: string;
  /** The arguments of the call. Of a `step`, its name only: its body is the steps in it. */
  args: Encoded[];
  /** The group this step happened in. */
  parent?: number;
  /** Of an `expect`: the value the assertion is about. */
  subject?: Encoded;
  /** The step can wait, so the step debugger can hold the play function before it (`PAUSE_AFTER`), and before no other. */
  waits?: true;
};
/** How a step ended. `ms`: how long it took. */
type StepEnd = { status: 'passed' | 'failed'; ms: number; error?: ErrorInfo };

/**
 * One entry of the stream `core/steps`: something a play function or an `afterEach` did with what
 * its context gave it. A step has two entries with the same `id`: one when it starts, with what
 * was called, and one when it ends, with how. `foldSteps` makes the list of them.
 */
export type StepEntry = (StepCall & { status: 'running' }) | ({ id: number } & StepEnd);
/** A step as a list shows it. `running`: it has not ended, or the run was over before it did. */
export type Step = StepCall & ({ status: 'running' } | StepEnd);

/** The steps of a run from the entries of its stream, in the order they started. */
export const foldSteps = (entries: StepEntry[]): Step[] => {
  const steps = new Map<number, Step>();
  for (const entry of entries) steps.set(entry.id, { ...steps.get(entry.id), ...entry } as Step);
  return [...steps.values()];
};

/**
 * How the test of a story went, said once when it is over: after the play function and the
 * `afterEach` hooks that take a tool. It is what the stream `core/steps` said, as a fact, so the
 * server keeps it: a page that was not there for the run has the steps, and the sidebar a status.
 * `status` is `success` or `error`, `count` the number of steps. A story without a test (no play
 * function, and no `afterEach` that takes a tool) does not report this.
 * A run that fails with its test under way (the story throws on a click, something is caught by
 * nobody) says it then, with `error` and the steps so far: one that had not ended is `running`.
 * What a test failed with outside any step (a play function that throws by itself) is not here:
 * it is the `error` of `core/render`.
 */
export type TestFact = FactFields & { steps: Step[] };

/**
 * The step debugger's whole protocol is this global, set for one story (`SessionState.stories`).
 * A number n holds the play function after step n: the next step that can wait (a user event, a
 * `findBy` query, a `step`, `mount`, a `waitFor`) does not start while the global says so. Another
 * number moves the hold, `undefined` lets the play function go on, and going back is a rerun with a
 * lower number. A step that cannot wait (`getBy`, a plain `expect`, `spyOn`) runs on to the next
 * one that can. A step says which of the two it is: `waits`.
 */
export const PAUSE_AFTER = 'pauseAfter';

/**
 * A host that shows a story to be read, and not to be tested, says so with this global: a docs
 * page does, for every frame it has. The story is then shown and its run is over: no play
 * function, no `afterEach`, so no check of an addon either, and nothing they need is loaded. A
 * play function that takes `mount` is not asked: the story is shown as any other. The run still
 * ends with `played`, so a host waits for the same phase.
 * The reason is the page around the frame: a play function that focuses an element scrolls that
 * page to its frame, and twenty stories that play at once is not what a reader opened the page for.
 */
export const SHOWN_ONLY = 'shownOnly';

/**
 * How tall a whole app says it is, in pixels. An app is made for a window, and scrolls in it: what
 * is as tall as the window, stays at its bottom or opens over it has no place in a frame that is as
 * tall as the page.
 */
export const APP_HEIGHT = 600;

/** The story as its own code composed it (CSF4 `story.composed`), encoded. */
export type Prepared = {
  name: string;
  /** The story's own args, before any override. */
  args: Record<string, Encoded>;
  /** As the code declared them. The server merges them with component meta (see `Story.argTypes`). */
  argTypes: Record<string, DeclaredArgType>;
  parameters: Record<string, Encoded>;
  tags: string[];
  /** Globals this story sets itself. A tool for one of these is locked. */
  globals: Record<string, Encoded>;
  /** The story has a test: a play function, or an `afterEach` that takes a tool. Its run reports `core/steps` and `core/test`. */
  tested: boolean;
};

/**
 * A global as a preview file declares it, CSF's `globalTypes`: with `toolbar` it is a tool of the
 * project. The server reads these from the preview file's source, without running it
 * (`plugin/project-tools.ts`), so they are literals.
 */
export type GlobalType = {
  description?: string;
  toolbar?: {
    title?: string;
    icon?: IconName;
    items?: (Json | { value: Json; title?: string; icon?: IconName })[];
    dynamicTitle?: boolean;
  };
};

export const reports = {
  render: defineReport<RenderFact>('core/render'),
  prepared: defineReport<Prepared>('core/prepared'),
  /**
   * How tall the story is, and how wide and how tall the window of its page was then: a story can be
   * as tall as its window, and a frame that follows it would grow without end. A whole app is as
   * tall as a window has to be (`APP_HEIGHT`).
   */
  height: defineReport<{ height: number; width: number; window: number }>('core/height'),
  /** Of a story that is a page of a whole app: the address the app is at, from its first slash. Said again after every navigation. */
  address: defineReport<{ url: string }>('core/address'),
  steps: defineReport<StepEntry>('core/steps', { mode: 'stream' }),
  test: defineReport<TestFact>('core/test'),
  /** A picture of the story as its run left it, a PNG as base64. Only a run that was asked for pictures reports it (`RunAsk.pictures`). */
  picture: defineReport<string>('core/picture'),
};
// Kinds the built-in addons define, for orientation:
//   actions/calls        stream   one entry per call of an action
//   a11y/result          fact     { status, count, violations, incomplete, passes } (`@turbobook/addon-a11y/report`)

/**
 * A fact as the server keeps it. Only a run someone asked the server for writes these (the test
 * widget, watch mode, an agent, the static build). A tab's reports stay in the tab.
 */
export type ServerReport<T = Json> = {
  kind: string;
  storyId: StoryId;
  value: T;
  at: number;
  /** The source revision the run saw. See `Story.rev`. */
  rev: string;
};

// Validity. A server report is valid while its `rev` equals the story's current revision.
// The revision of a story changes when any module its story file reaches changes; the server reads
// that from Vite's client module graph (the importers of the changed file), so it runs no user code.
// A stylesheet counts by what it compiles to, not by the files it was compiled from: Tailwind makes
// every file it scans a dependency of the stylesheet, so otherwise every save would end every report.
// An invalid report is never served, and no read starts a run or waits for one: it answers
// without, and the tab fills the value in from its own run of the story.
// In a static build every report is of the run of that build, so all are valid.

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
  /** The id of the title, which the stories of one file share. It is the part of `id` before the `--`. */
  componentId: string;
  /**
   * Its tags as Storybook combines them (`combineTags`): `dev` and `test`, then the preview file's,
   * the meta's and the story's own, read from the text. `play-fn` is there when it has a play function.
   */
  tags: string[];
  /** The doc comment above the story's export, from the text. */
  description?: string;
  component?: ComponentRef;
  /**
   * The parameters the toolbar draws from (`parameters.backgrounds` and `parameters.viewport`), of
   * the preview file, the meta and the story, merged as Storybook merges parameters. From the text,
   * so the toolbar has them before the story ran. `problems`: what of them is not a literal there.
   */
  parameters?: ToolbarParameters;
  /**
   * The globals the story sets itself, its meta's and its own (`globals: { theme: 'dark' }`), from
   * the text. A tool for one of them shows that value and is locked: the story decides it.
   */
  globals?: Record<string, Json>;
  problems?: SourceProblem[];
};
export type DocsEntry = {
  type: 'docs';
  id: string;
  title: string;
  name: string;
  importPath: string;
  tags: string[];
  /** A page of a component (generated, or an MDX file with `<Meta of>`) or of a file's own stories (`*.docs.ts`): the `componentId` of the stories it documents. */ of?: string;
};

/**
 * A docs page is MDX, or the doc comment above the meta of a story file that is called
 * `*.docs.ts(x)`. In MDX, Markdown and docs blocks are rendered by the manager, as data. Every other
 * piece of JSX is the author's own code, so it is an inline story: an unnamed story made from that
 * piece, shown in a story frame like any other. Neighbouring pieces are one inline story.
 * An inline story is a `StoryEntry` with this tag. It is in the index, so a run measures
 * it, and the sidebar leaves it out. Its `title`, `componentId` and `importPath` are the docs
 * page's, its `name` is `<the page's name> inline <n>`, and its `exportName` is `Inline<n>` in the
 * module the split writes. So its id is made like any story's and has one `--`.
 */
export const INLINE_TAG = 'inline';
export const inlineStoryId = (docsId: string, n: number): StoryId => `${docsId}-inline-${n}`;
export const isInline = (entry: { tags: string[] }): boolean => entry.tags.includes(INLINE_TAG);
/**
 * The tags every story starts with, as in Storybook, and what each means when it is taken away:
 *   dev        it is in the sidebar. `!dev` leaves it out there; its address and its test stay.
 *   test       it is a test. `!test`: it is not run as one, and has no status.
 * `autodocs` is not one of them: it asks for a docs page of the component, and a story that has
 * it is on that page (`!autodocs` leaves it off).
 */
export const DEFAULT_TAGS = ['dev', 'test'];
/** The tags of the levels, from the first to the last: `!tag` takes one away, and a later level gives it back. The last word counts. */
export const combineTags = (...tags: string[]): string[] => {
  const result = new Set<string>();
  for (const tag of tags)
    if (tag.startsWith('!')) result.delete(tag.slice(1));
    else result.add(tag);
  return [...result];
};
/** An object written as `{ … }`. One made with `Object.create(null)` is not: a merge takes it whole. */
const isLiteralObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;
/**
 * How parameters merge, as in Storybook: a plain object key by key, all the way down. Anything else
 * takes the place of what was there, and `undefined` changes nothing. The story page composes a
 * story's parameters with it, and the server the parameters it reads from the text.
 */
export const deepMerge = <T extends Record<string, any>>(target: T, source: object = {}): T => {
  const out: Record<string, any> = { ...target };
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined)
      out[key] =
        isLiteralObject(value) && isLiteralObject(out[key]) ? deepMerge(out[key], value) : value;
  }
  return out as T;
};
/**
 * A story is a test, as in Storybook, unless it is tagged `!test`. An inline story of a docs page is
 * none: it is a piece of a page. A run of every story is a run of these.
 */
export const isTest = (entry: { tags: string[] }): boolean =>
  !isInline(entry) && entry.tags.includes('test');

/**
 * What the split makes of an MDX file for the manager, and what the doc comment of a `*.docs.ts` is
 * read as: the parts of a page from top to bottom, as a tree of data. Where an element is drawn is
 * read off its import, in the MDX file itself:
 *   prose      Markdown, as the HTML it stands for
 *   block      an element imported from `turbobook/blocks`, with its props. The server makes of it
 *              what it shows; the blocks module itself is never run.
 *   component  an element imported from a module the manager links (`DocsComponents`): a React
 *              component of the manager's own graph, drawn there with its props and its children.
 *              `module` is that module, by its path from the project's root; `name` the export, or
 *              a path into it (`Tabs.Tab`).
 *   inline     any other JSX, the author's app code: inline story `n` of the page (`inlineStoryId`)
 *   problem    a piece that fits none of these, said where it stands
 * Nothing of the MDX file runs to make them. A component runs in the manager, which is the point of
 * it: what the author's own docs components draw is part of the manager's page, first HTML included.
 */
export type DocsPart =
  | { type: 'prose'; html: string; links?: ProseLink[] }
  | { type: 'block'; name: string; props: Record<string, BlockProp>; line: number }
  | {
      type: 'component';
      module: string;
      name: string;
      props: Record<string, Json>;
      children: DocsPart[];
      line: number;
    }
  | { type: 'inline'; n: number }
  | { type: 'problem'; message: string };
/** A link in prose to something the file names (`{@link Sending}` in a `*.docs.ts`): `<a data-link="0">` in the HTML is the first of these. */
export type ProseLink = { of: BlockProp; name: string; line: number };
/** A block's props are data: what the file writes as a literal, and a reference to something it imports. */
export type BlockProp = Json | BlockRef | BlockProp[] | { [key: string]: BlockProp };
/**
 * What a prop names when it names something the file imports: a story (`of={ButtonStories.Primary}`),
 * a story file whole, as the `componentId` of its stories (`of={ButtonStories}`), or anything else,
 * as the file and the export (`of={Button}`: a component, for its props).
 */
export type BlockRef = { $story: StoryId } | { $stories: string } | ImportRef;
export type ImportRef = { $import: { file: string; name: string } };
/** A docs page as the server has it. `parts` is not there for a generated page: its addon says what such a page is made of. */
export type DocsPage = DocsEntry & { parts?: DocsPart[] };
export type IndexEntry = StoryEntry | DocsEntry;
/** In sidebar order. The list is read from source alone: nothing a run reported is in it. */
export type Index = { entries: IndexEntry[] };

/**
 * What the sidebar shows next to a story: the status of every story that has one, which is the
 * worst among its valid server facts (`Story.status`). It is apart from the index because it
 * changes with every run and the index only with the source. The server gives it with
 * `Turbobook.statuses()` and bumps the change key `statuses` when the status of any fact of any story changes.
 * For a story that a tab has open in a frame, that frame's facts go first, as for everything else.
 */
export type Statuses = Record<StoryId, Status>;

/**
 * A run of stories that someone asked for, as the server tells it with `Turbobook.tests()`: a person
 * at the test widget, a command line, the static build, or watch mode for whoever switched it on.
 * It says nothing of what runs a story. The change key `tests` says that it changed.
 */
export type TestRun = {
  /** How many stories the run is of, and how many of them have had their run. A run that is joined grows; one that is stopped is of what it ran. */
  total: number;
  done: number;
  running: boolean;
  /**
   * How long the run took, in milliseconds, once it is over. Not when: a result is of the story's
   * current source or it is not there, so its age says nothing, and a page that a server rendered
   * (and a static build froze) says the same in the browser.
   */
  ms?: number;
  /** Watch mode: a change to the source asks for a run of the stories it reached. */
  watching: boolean;
  /** The run could not run its stories: why. */
  error?: string;
};

/**
 * What the runs the server keeps found, by kind of fact, for every kind that says a status
 * (`core/render`, `core/test`, `a11y/result`): the worst status among the stories, how many
 * stories have an error or a warning there, and the first story with that worst status. It is the
 * project's side of what a story's own answer says in `facts`. The server works it out in the pass
 * that makes `Statuses`, gives it with `Turbobook.found()`, and it changes with the same key, `statuses`.
 */
export type Found = Record<string, { status: Status; count: number; storyId: StoryId }>;

/** What a run is asked for. Without stories and files: every story that is a test. */
export type RunAsk = {
  storyIds?: StoryId[];
  /** Story files (and docs pages), from the project's root: every story in them. */
  files?: string[];
  /** A picture of each story, as its run leaves it (`reports.picture`). */
  pictures?: boolean;
};

/**
 * How one story of a run that was waited for came out: its status now, the status its last run
 * before had (`was`, whatever source that run saw), and, when it failed, the first fact that says
 * so (`kind`) with what it failed with and where. A run whose facts say no status is `success`.
 * No `status`: the run said nothing of it (the story did not come up).
 */
export type RunOutcome = {
  id: StoryId;
  status?: Status;
  was?: Status;
  error?: { kind: string; message: string; at?: SourceLocation };
};

/** The stories a run was asked for, and the status each had before it: what `outcome` compares with. */
export type Asked = { storyIds: StoryId[]; was: Record<StoryId, Status | undefined> };

/** A story whose source changed since its last run: what that run said. */
export type Changed = { id: StoryId; was: Status };

/** What kind of value a prop takes, which decides its control. These are the names of Storybook's component meta. */
export type PropKind =
  | 'boolean'
  | 'string'
  | 'number'
  | 'function'
  | 'symbol'
  | 'date'
  | 'enum'
  | 'array'
  | 'object'
  | 'node'
  | 'union'
  | 'intersection'
  | 'literal'
  | 'tuple'
  | 'other';
export type Prop = {
  name: string;
  description: string;
  required: boolean;
  type: string;
  kind: PropKind;
  options?: string[];
  defaultValue?: string;
};
export type ComponentMeta = { ref: ComponentRef; description: string; props: Prop[] };

export type ControlType =
  | 'boolean'
  | 'text'
  | 'number'
  | 'range'
  | 'color'
  | 'date'
  | 'object'
  | 'file'
  | 'radio'
  | 'inline-radio'
  | 'check'
  | 'inline-check'
  | 'select'
  | 'multi-select';
export type Control = {
  type: ControlType;
  min?: number;
  max?: number;
  step?: number;
  accept?: string;
  presetColors?: string[];
  labels?: Record<string, string>;
};
export type Condition = {
  arg?: string;
  global?: string;
  exists?: boolean;
  truthy?: boolean;
  eq?: Json;
  neq?: Json;
};

/**
 * An argType as story code writes it. Everything is optional. It has no kind: for an arg that no
 * prop describes, the control is inferred from the story's own value of it (`Prepared.args`).
 */
export type DeclaredArgType = {
  name?: string;
  description?: string;
  control?: false | ControlType | Control;
  /** With `mapping` in the story, these are the keys; the mapped values stay in the story page. */
  options?: Json[];
  table?: {
    category?: string;
    subcategory?: string;
    disable?: boolean;
    type?: { summary?: string };
    defaultValue?: { summary?: string };
  };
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
 * The one place argTypes are merged, on the server, inside `Turbobook.story()`:
 * a row per prop of the component, a row per extra arg, the declared argType on top, and the
 * control inferred when the code names none: from the prop's kind, or from the arg's own value
 * when no prop describes it. Panels, docs blocks and tools all read the result; none merges again.
 */
export type MergeArgTypes = (
  meta: ComponentMeta | undefined,
  prepared: Prepared | undefined,
) => Record<string, ArgType>;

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

/** The names of the manager's icon set (`components/icons.ts`), for a tool that is data: a project's, read from its preview file. */
export type IconName =
  | 'accessibility' | 'beaker' | 'bookmark' | 'browser' | 'circle' | 'circlehollow' | 'component' | 'contrast' | 'eye' | 'flag'
  | 'globe' | 'grid' | 'grow' | 'heart' | 'lightning' | 'mirror' | 'mobile' | 'moon' | 'outline' | 'paintbrush'
  | 'photo' | 'ruler' | 'star' | 'sun' | 'tablet' | 'timer' | 'user' | 'zoom'; // prettier-ignore

/**
 * A tool: something in the toolbar that sets one value. No `items` means on and off: the value is
 * `true` or `false`. With items it is a menu, and choosing an item sets the value to that item's.
 *
 * A tool says who reads its value, as every parameter has one reader:
 *   story     the value is a global: it goes to the story page, the story's own code reads it
 *             (`context.globals.theme`), and a change renders the story again.
 *   manager   only the manager reads it, as the canvas reads `zoom`. It is never sent to a story
 *             page, so changing it renders no story and it is not among a story's globals.
 *
 * A tool has two homes. The core's and an addon's are in their manager entry (`defineManagerAddon`
 * of `turbobook/manager`), where its icon is an imported component. A project's own are CSF's
 * `globalTypes` in its preview file, read from the source, and are this shape as data.
 */
export type Tool<TIcon = IconName> = {
  /** The name of the value. Of a tool a story reads, the name of the global. */
  name: string;
  title: string;
  icon?: TIcon;
  items?: { value: Json; title: string; icon?: TIcon }[];
  /** Show the chosen item's title in the toolbar. */
  dynamicTitle?: boolean;
  /**
   * Who reads it. What a global is while the session does not hold it is the preview file's
   * `initialGlobals`, which the story page starts with and the server reads from the same file: so
   * the toolbar and the story start from one value, and a tool has no default of its own. A value
   * only the manager reads is undefined until it is set, and the manager knows what that means.
   */
  reader: 'story' | 'manager';
};

/**
 * The core's two tools that a project, a component and a story set through `parameters`, in
 * Storybook's names and shapes (`shared/toolbar.ts` resolves them). A global names an option by its
 * key: `globals: { backgrounds: { value: 'dark', grid: true } }`, `globals: { viewport: { value:
 * 'mobile1', isRotated: true } }`.
 */
export type Background = { name: string; value: string };
export type BackgroundsParameter = { options?: Record<string, Background>; disable?: boolean };
export type ViewportType = 'desktop' | 'mobile' | 'tablet' | 'watch' | 'other';
export type Viewport = {
  name: string;
  styles: { width: string; height: string };
  type?: ViewportType;
};
export type ViewportParameter = { options?: Record<string, Viewport>; disable?: boolean };
/** The parameters the toolbar draws from. Each level merges over the one before: the preview file's, the meta's, the story's. */
export type ToolbarParameters = {
  backgrounds?: BackgroundsParameter;
  viewport?: ViewportParameter;
};

/** Where in a file the server could not read something, and why. Shown on the page, with the line. */
export type SourceProblem = { file: string; line: number; message: string };

/**
 * What the toolbar takes from the project's preview file, read from its source without running it:
 * the `globalTypes` that have a `toolbar`, and the `initialGlobals`, which are where every global
 * starts, a tool's of the core or an addon too. `problems`: what the server could not read there,
 * because it is not a literal; it leaves that part out and reads the rest.
 */
export type ProjectTools = {
  tools: Tool[];
  initialGlobals: Record<string, Json>;
  problems: SourceProblem[];
  /** The preview file's `parameters.backgrounds` and `parameters.viewport`: the menus of a page that is not a story's. */
  parameters?: ToolbarParameters;
};

// ───────────────────────────── 6. The change signal ─────────────────────────────

/**
 *   index              the list changed
 *   project            the preview file changed
 *   story:<id>         that story's revision, or one of its server reports, changed
 *   docs:<id>          the file of that docs page changed: its parts may be other ones
 *   statuses           the status of some story changed (`Statuses`, `Found`)
 *   tests              the run someone asked for got further, or watch mode was switched (`TestRun`)
 *   component:<file>   the meta of a component in that file changed
 *   link               the manager itself was linked again: reload the page
 */
export type ChangeKey =
  | 'index'
  | 'project'
  | 'statuses'
  | 'tests'
  | 'link'
  | `story:${string}`
  | `docs:${string}`
  | `component:${string}`
  /** A file of the project that an answer read as text: the Markdown a docs page imports, a story file. */
  | `file:${string}`;

/**
 * Where a manager listens for the signal: server-sent events, one `ChangeSignal` as JSON per event.
 * Dev only. `?after=<epoch>:<place>` says what the listener has seen: the id of an event is such a
 * place, and a page is made with the place the signal was at.
 */
export const eventsUrl = (base: string): string => `${base}/_events`;

/** Sent to every open manager. */
export type ChangeSignal = {
  /** One per server start. A manager that sees another epoch than its page's loads the page again. */
  epoch: string;
  key: ChangeKey;
  /**
   * The answers that were computed from this key, as their addresses under `<base>/api/`, without
   * `.json`: `story/example-button--primary`. The server learns them while it answers, so a manager
   * keeps no record of what an answer depends on. It asks again for the ones it holds.
   */
  paths: string[];
};

// ───────────────────────────── 7. The server ─────────────────────────────

/**
 * What an endpoint is handed: `c.var.turbobook` in every route of the API. The API itself is not typed
 * here. It is a Hono app (`src/server/api.ts`, and an addon's own server file), its address is
 * `<base>/api/<path>.json`, the same from the dev server and as a file of a static build, and the
 * type of the app is what types the manager's calls. A `GET` is frozen by a static build; a route
 * with a parameter says which ids there are (`everyStory`, `everyDocsPage`). Anything else (a
 * `POST`) needs the dev server, and the UI hides what needs it.
 */
export type Turbobook = {
  /** False in a static build: nothing changes after it, and nobody waits for a run. */
  live: boolean;
  index(): Promise<Index>;
  /** `undefined`: no such story. It can be gone between the list and this call, which is not an error. */
  story(id: StoryId): Promise<Story | undefined>;
  /** A docs page with its parts. `undefined`: no such page. */
  docs(id: string): Promise<DocsPage | undefined>;
  statuses(): Promise<Statuses>;
  /** The project's own tools, read from its preview file. */
  tools(): Promise<ProjectTools>;
  component(ref: ComponentRef): Promise<ComponentMeta | undefined>;
  tests(): Promise<TestRun>;
  found(): Promise<Found>;
  /**
   * Asks for a run of these stories, or of every story: each runs again, whatever is kept of it, and
   * what it reports is kept. It does not wait for the run: `tests()` says how far it is, and
   * `outcome` waits for it. A story file that is named is read again first. Stories
   * asked for while a run is under way join it. What runs a story is not said here: it is
   * Vitest (`plugin/vitest/runner.ts`).
   */
  run(ask?: RunAsk): Promise<Asked>;
  /** Resolves when no run is under way, with how each story that was asked for came out. */
  outcome(asked: Asked): Promise<RunOutcome[]>;
  /** The stories that are tests whose source changed since their last run, and those that never ran. */
  changed(): Promise<{ stories: Changed[]; never: StoryId[] }>;
  /** Stops the run: what waits does not start. Resolves when it is over. */
  stop(): Promise<void>;
  /** Switches watch mode (`TestRun.watching`). */
  watch(watching: boolean): void;
};

// ─────────────────────── 8. What an addon is ───────────────────────
//
// Everything is declared with real imports, as CSF4 does: no string names a package, a file or an
// export where an import can stand. An addon lives in up to three runtimes, and each is declared
// where that runtime is:
//
//   Node          what `vite.config.ts` imports: `turbobook({ addons: [perf({ top: 10 })] })`. This
//                 type. Its endpoints run in Node too, so they are a real value, the app itself.
//                 Only its manager entry, which Node must not load, is named by address.
//   the manager   its manager entry: `defineManagerAddon({ panels, pages, tools })` of
//                 `turbobook/manager`, with plain imports of its components. The manager is linked
//                 on the user's machine as one graph with every addon's manager entry in it.
//   a story page  its preview entry: `definePreviewAddon(…)`, which a preview file imports and lists,
//                 `definePreview({ addons: [perf()] })`. That import is its declaration, and it
//                 types the addon's parameters there. The Node half does not name it again.
//
// A project lists an addon in two places: `vite.config.ts` and its preview file.

/**
 * The address of a module, given by the file that declares it: `new URL('./manager.tsx', import.meta.url)`.
 * It is not an import because Node must not load that module: it is the code of another runtime.
 * The file has to be there when the server starts, and the message says which addon names it.
 */
export type ModuleUrl = URL;

/**
 * An addon's Node half. It is an imported function that returns this, as a Vite plugin is, and its
 * options are that function's arguments:
 *
 *     import type { Addon } from 'turbobook/vite';
 *     import api from './api.ts';
 *
 *     export default function perf({ top = 5 } = {}): Addon {
 *       return { name: 'perf', manager: new URL('./manager.tsx', import.meta.url), api };
 *     }
 *
 * Every part but the name is optional. What is core (Controls, Actions, Interactions, Docs) is
 * declared in this same shape, from inside this package (`src/addons/`), and the core lists it itself.
 */
export type Addon = {
  /**
   * Unique among the addons of a project: two addons of one name stop the server. It is the first
   * part of what the addon calls its own: its reports (`perf/render`) and its addresses (`api/perf/…`).
   * Lower case letters, digits and dashes.
   */
  name: string;
  /** Its manager entry: a module whose default export is `defineManagerAddon(…)`. */
  manager?: ModuleUrl;
  /**
   * Its endpoints: a Hono app made with `createApi()` of `turbobook/server`, imported or written in
   * place. It runs in Node, in the process of the dev server or of the build, as the rest of
   * `vite.config.ts` does: a change to it is a change to the config. Every path starts with the
   * addon's name: `/perf/:storyId`. An addon needs this only when it computes something in Node.
   */
  api?: Hono<any, any, any>;
};

/** `turbobook(options)` in the user's `vite.config.ts`. */
export type TurbobookOptions = {
  /** Globs of story files and docs pages (`*.docs.ts(x)` and MDX), from the project root. */
  stories?: string[];
  /** The addons, each as its function gives it: `addons: [a11y(), perf({ top: 10 })]`. */
  addons?: Addon[];
  /** Where the dev server serves Turbobook. The static build is served from Vite's own `base`. */
  base?: string;
  outDir?: string;
  /**
   * Runs of stories outside a tab: the ones the dev server is asked for (the test widget, watch
   * mode, an agent) and the one of a static build. They go through Vitest, in the Chrome that is
   * installed. On by default, and then a static build runs every story once and fails when one
   * does not pass its run (it fails, it does not run to its end, or it reports an error, such as an
   * accessibility finding that counts as one), or when nothing can run them. A story tagged `!test`
   * is not a test, as in Storybook: it may do any of those. The build is written whole all the same.
   * `false`: no such runs, and a static build is written without what only a run can tell (a
   * story's own values, its height, its status). `concurrency` is how many story files run at once.
   */
  run?: boolean | { concurrency?: number };
  /**
   * A run from the command line (`vitest`) compares a story with the picture of it that is kept
   * next to its file, in `__screenshots__`. Off by default: only a story tagged `screenshot` then.
   * On: every story that is not tagged `!screenshot`. `vitest -u` writes the pictures.
   *
   * A picture depends on the machine that made it (its fonts, how it draws them), so pictures are
   * made and compared on one platform: Linux, where CI runs. Elsewhere a story runs as a test and
   * its picture is not looked at. `platforms` names others to keep pictures of too, each its own file.
   */
  screenshots?: boolean | { platforms: Platform[] };
  /**
   * The order of the sidebar, as Storybook's `storySorts` in its `main.ts`: each sorter breaks the
   * ties of those before it, and all of them those of the order without them. That order is the
   * order of the `stories` patterns, and within one pattern by name, a title's pages as its file
   * has them. (Storybook's own without sorters is the order of the files.)
   *
   *     storySorts: [{ order: ['Introduction', 'Example', ['Button', '*']] }]
   */
  storySorts?: StorySort[];
};

/**
 * A sorter of the sidebar, as Storybook's `storySorts` in its `main.ts` has them, so one moves over
 * as it is: a comparator of two entries, a sort object, or an order (`['Intro', 'Example', ['Button', '*']]`).
 */
export type StorySort = StorySortComparator | StorySortObject | StorySortOrder;
/** Two entries as Storybook's comparator gets them: its `IndexEntry`. */
export type StorySortComparator = (a: SortEntry, b: SortEntry) => number;
export type SortEntry = {
  id: string;
  title: string;
  name: string;
  importPath: string;
  type: 'story' | 'docs';
  tags: string[];
};
/** Names in the order they come in, a nested list for what is under the name before it, `'*'` for every name the list does not have. */
export type StorySortOrder = (string | StorySortOrder)[];
export type StorySortObject = {
  /** What is not in `order`: as it was (`'configure'`, the default), or by name. */
  method?: 'configure' | 'alphabetical';
  order?: StorySortOrder;
  locales?: string;
  /** Sorts the stories of a component by name too. */
  includeNames?: boolean;
};

/** Where a picture of a story is made: what Node calls the platform. */
export type Platform = 'linux' | 'darwin' | 'win32';

/** What preview code calls. `turbobook/preview` implements it over section 3. */
export type PreviewChannel = {
  /**
   * Sent as it is: a report's value is JSON by its definition's type. Whoever builds the value
   * encodes the fields that hold a user's value (an arg, a parameter, the argument of a call) with
   * `encodeValue`, and types them `Encoded`. Only the definition knows which fields those are.
   */
  report<T>(def: ReportDef<T>, value: T): void;
  /** The current page state, and every later one. For code that is not a decorator. */
  state(): PageState;
  onState(listener: (state: PageState) => void): () => void;
  /** The run the page is in, as every message says it (`Run`). What an addon keeps of a run is of that run only. */
  run(): number;
};
