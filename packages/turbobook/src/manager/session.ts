// The session: what this tab holds. The globals, and for every story the args that replace its own.
//
// It lives in the tab's memory, so a control and the story follow a change at once. The URL of the
// page that is open says the same (`?args=…&globals=…`) a moment later, because a browser lets a
// page write its URL only so often. And the URL is read whenever the router arrives somewhere: a
// page that was just loaded, a link, back and forward. So a link is the whole state, and the
// server renders the page from it.
//
// The router is used in two places here: `useUrl` reads where it is, and `update` writes the query.
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { useLocation, useRouter, type AnyRouter } from '@tanstack/react-router';
import { useSyncExternalStore, type MouseEvent } from 'react';

import { sameArg } from '../shared/conditions.ts';
import {
  decodeValue,
  encodeValue,
  MANAGER_GAP_MS,
  pageStateFor,
  parseManagerHref,
  type Args,
  type Encoded,
  type Globals,
  type Json,
  type PageState,
  type SessionState,
  type SourceProblem,
  type StoryId,
  type ToolbarParameters,
} from '../shared/contracts.ts';
import type { ManagerTool } from './addon.ts';
import { useManager } from './context.tsx';
import { projectTools, story as storyAnswer } from './read.ts';

/**
 * A query as the router has it: every value that is JSON is parsed, the rest is text. That is the
 * contract's format for `args` and `globals` (`managerHref`), so the router reads and writes them.
 */
export type Search = Record<string, unknown>;
/** A place in the manager: the path from its base, and the query. */
type Url = { pathname: string; search: Search };
/** The session's two parameters of the manager's URL. Every other parameter belongs to someone else and is left as it is. */
type Name = 'args' | 'globals';

function read(search: Search, name: Name): Record<string, unknown> {
  const value = decodeValue((search[name] ?? {}) as Encoded);
  // Anything else is a link someone edited by hand.
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

const put = (search: Search, name: Name, value: Record<string, unknown>): Search => ({
  ...search,
  [name]: Object.keys(value).length > 0 ? encodeValue(value) : undefined,
});

/** A record without one of its keys. */
function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _, ...rest } = record;
  return rest;
}

/** The story a manager URL shows, if it shows one: `/story/<id>`. */
const storyOf = ({ pathname }: Url): StoryId | undefined => /^\/story\/([^/]+)/.exec(pathname)?.[1];

/** A session in which a story has these args, or these globals of its own. A story with neither is not in it. */
function withStory(
  session: SessionState,
  storyId: StoryId,
  part: { args?: Args; globals?: Globals },
): SessionState {
  const { [storyId]: before = { args: {}, globals: {} }, ...stories } = session.stories;
  const story = { ...before, ...part };
  return {
    ...session,
    stories:
      Object.keys(story.args).length + Object.keys(story.globals).length > 0
        ? { ...stories, [storyId]: story }
        : stories,
  };
}
const withArgs = (session: SessionState, storyId: StoryId, args: Args) =>
  withStory(session, storyId, { args });

/** The session after arriving at a URL: the globals are the URL's, and so are the args of the story it shows. */
function arrive(session: SessionState, url: Url): SessionState {
  const storyId = storyOf(url);
  const next = { ...session, globals: read(url.search, 'globals') };
  return storyId ? withArgs(next, storyId, read(url.search, 'args')) : next;
}

/** A query with the session written into it: the globals, and the args of the story the link leads to. */
const project = (search: Search, { globals, stories }: SessionState, storyId?: StoryId): Search =>
  put(put(search, 'args', (storyId && stories[storyId]?.args) || {}), 'globals', globals);

/** `tab` is made once per page load, and nothing reads it yet. (Not `crypto.randomUUID`: a dev server opened from a phone is not a secure context.) */
const EMPTY: SessionState = { tab: Math.random().toString(36).slice(2), globals: {}, stories: {} };

// ───────────── The tab's memory. The server has none: it reads the one URL it was asked for. ─────────────

/**
 * What a tab holds, by its router. A tab has one router, so it has one of these. They are kept by
 * router and not as one of the module, so that the session reads and writes nothing but its
 * router: a manager on a history of its own (a test, a story) has a session of its own.
 */
type Tab = {
  session: SessionState;
  /**
   * The session the page was rendered with on the server: what the URL said when the tab first
   * read it. A part of the page that comes to life later than the rest (React does that, part by
   * part) starts from this one, and so from the HTML it finds, and follows the tab's memory from there.
   */
  rendered: SessionState;
  /** What the URL the router is at says about the session, and what this tab last wrote there itself. */
  at: string;
  written?: string;
  settling?: ReturnType<typeof setTimeout>;
  /** Hears of every change of `session`. */
  subscribe: (listener: () => void) => () => void;
  listeners: Set<() => void>;
};
const tabs = new WeakMap<AnyRouter, Tab>();

/** What a URL says about the session, as text: the same text is the same story, args and globals. */
const said = (url: Url) => JSON.stringify([storyOf(url), url.search.args, url.search.globals]);

/** Where the router is: the place its history is at, which is ahead of what it has rendered. */
const here = (router: AnyRouter): Url => router.parseLocation(router.history.location);

function tabOf(router: AnyRouter): Tab {
  let tab = tabs.get(router);
  if (!tab) {
    const session = arrive(EMPTY, here(router));
    const listeners = new Set<() => void>();
    const subscribe = (listener: () => void) => (
      listeners.add(listener),
      () => void listeners.delete(listener)
    );
    tabs.set(
      router,
      (tab = { session, rendered: session, at: said(here(router)), subscribe, listeners }),
    );
    // The router arrived at another URL: a link, back and forward, a URL that is replaced. Its
    // history says so at once, and nothing renders before that is over: the session has arrived
    // by the time a component reads it.
    router.history.subscribe(() => arrived(router, tab!));
  }
  return tab;
}

function change(tab: Tab, next: SessionState) {
  tab.session = next;
  for (const listener of tab.listeners) listener();
}

function arrived(router: AnyRouter, tab: Tab) {
  const before = tab.at;
  const url = here(router);
  tab.at = said(url);
  // This tab's own write coming back, which may be older than what has been typed since.
  if (tab.at === tab.written) return void (tab.written = undefined);
  // A URL that says what the last one said (another panel, another tag filter) was not made to change the session.
  if (tab.at === before) return;
  // A link made from the session, as the sidebar's are, says nothing the session does not hold already.
  if (tab.at !== said({ ...url, search: project(url.search, tab.session, storyOf(url)) }))
    change(tab, arrive(tab.session, url));
}

/**
 * The session changes, and the URL follows once it has been still for one gap: a browser refuses,
 * or silently drops, a URL that is written too often, and a key that is held down or a slider
 * changes the session thirty to sixty times a second. So two writes are never closer than the
 * contract's gap, and the last value is always written.
 */
function update(next: (session: SessionState) => SessionState, router: AnyRouter) {
  const tab = tabOf(router);
  change(tab, next(tab.session));
  clearTimeout(tab.settling);
  tab.settling = setTimeout(() => {
    // Whatever page is open by now: its URL gets what the session says of it.
    const url = here(router);
    const search = project(url.search, tab.session, storyOf(url));
    const text = said({ ...url, search });
    if (text === tab.at) return;
    tab.written = text;
    void router.navigate({ to: '.', search, hash: true, replace: true, resetScroll: false });
  }, MANAGER_GAP_MS);
}

// ─────────────────────────────────────────── For components ───────────────────────────────────────────

/** Where the router is. The query is the same object for as long as it says the same. */
function useUrl(): Url {
  const pathname = useLocation({ select: (location) => location.pathname });
  const search = useLocation({ select: (location) => location.search as Search });
  return { pathname, search };
}

const useTab = () => tabOf(useRouter());

export function useSession(): SessionState {
  const tab = useTab();
  // The browser starts from the URL the server rendered, so the first render is the same on both.
  return useSyncExternalStore(
    tab.subscribe,
    () => tab.session,
    () => tab.rendered,
  );
}

/**
 * What a page of this story is given: the globals and the story's args. Not the values of the tools
 * only the manager reads: those are never sent to a story page. `own` adds the story's own
 * globals. Those are not for sharing, so only the canvas asks for them, which shows the story that
 * is open. A link to the story's page and a frame on a docs page do not.
 */
export function usePageState(storyId: StoryId, { own = false } = {}): PageState {
  const session = useSession();
  const { mine } = useTools();
  const state = pageStateFor(session, storyId);
  return { ...state, globals: withoutKeys(own ? state.globals : session.globals, mine) };
}

/** The args that replace a story's own, a way to set some, and a way to take some of them, or all, out again. */
export function useArgs(
  storyId: StoryId,
): [args: Args, setArgs: (patch: Args) => void, resetArgs: (names?: string[]) => void] {
  const { args } = usePageState(storyId);
  const router = useRouter();
  const replace = (next: (args: Args) => Args) =>
    update(
      (session) => withArgs(session, storyId, next(session.stories[storyId]?.args ?? {})),
      router,
    );
  return [
    args,
    (patch) => replace((args) => ({ ...args, ...patch })),
    (names) =>
      replace((args) =>
        names
          ? Object.fromEntries(Object.entries(args).filter(([name]) => !names.includes(name)))
          : {},
      ),
  ];
}

const withoutKeys = (record: Globals, keys: string[]): Globals =>
  keys.some((key) => key in record)
    ? Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key)))
    : record;

/**
 * The toolbar's tools, as one list: those of the core and the addons, from their manager entries,
 * then the project's own, read from its preview file. A tool of the project takes the place of the
 * one it names, where that stood: that is how a project gives `background` its own colours.
 * With them what each value is while the session does not hold it (`defaults`: the preview file's
 * `initialGlobals`, which a story page starts with too), which of them only the manager reads
 * (`mine`), and what of the preview file could not be read (`problems`). The
 * root's loader has asked for the project's, and everything that reads a value is drawn under the root.
 */
export function useTools() {
  const { tools } = useManager();
  const { data } = useSuspenseQuery(projectTools);
  return {
    ...toolsOf([...tools, ...(data.tools as ManagerTool[])], data.initialGlobals),
    problems: data.problems,
  };
}

/** One tool per name, the later in the list in the place of the earlier; and what each value is while the session does not hold it. */
function toolsOf(list: ManagerTool[], initialGlobals: Globals) {
  const byName = new Map<string, ManagerTool>();
  for (const tool of list) byName.set(tool.name, tool);
  const all = [...byName.values()];
  return {
    tools: all,
    defaults: initialGlobals,
    mine: all.filter((tool) => tool.reader === 'manager').map((tool) => tool.name),
  };
}

/** What a value is while the session does not hold it. */
const useInitialGlobals = (): Globals => useTools().defaults;

/**
 * The globals the session holds. Whoever reads only these does not render when an arg changes,
 * which is at every key in a control: a change of args keeps the object the globals are in.
 */
function useHeldGlobals(): Globals {
  const tab = useTab();
  return useSyncExternalStore(
    tab.subscribe,
    () => tab.session.globals,
    () => tab.rendered.globals,
  );
}

/** Every global as a story sees it: the tools' defaults, with the session's on top, and none of what only the manager reads. */
export function useGlobals(): Globals {
  const { defaults, mine } = useTools();
  const globals = useHeldGlobals();
  return withoutKeys({ ...defaults, ...globals }, mine);
}

/**
 * One value of the session, by its name: a global, or the value of a tool only the manager reads,
 * as the canvas reads `zoom`. It is the preview file's `initialGlobals` while the session does not
 * hold it, and there is a way to set it. (A link can name a value that is the default. It is held until one is set.)
 */
export function useGlobal<T>(
  key: string,
): [value: T | undefined, setGlobal: (value: T | undefined) => void] {
  const initial = useInitialGlobals();
  const globals = useHeldGlobals();
  const setGlobals = useSetGlobals();
  return [
    (key in globals ? globals[key] : initial[key]) as T | undefined,
    (value) => setGlobals({ [key]: value }),
  ];
}

/**
 * A global of one story's own: addon state that belongs to that story and is not for sharing,
 * such as the step its debugger stands at. The story in the canvas sees it on top of the session's
 * globals. It is in the tab's memory and in the URL of the canvas's frame, and in no URL of the
 * manager or link to the story, so the server never renders with it. `undefined` takes it out,
 * and it lasts while the story is open (`leaveStory`).
 */
export function useStoryGlobal<T>(
  storyId: StoryId,
  key: string,
): [value: T | undefined, setGlobal: (value: T | undefined) => void] {
  const value = useSession().stories[storyId]?.globals[key] as T | undefined;
  const router = useRouter();
  const set = (next: T | undefined) =>
    update((session) => {
      const rest = without(session.stories[storyId]?.globals ?? {}, key);
      return withStory(session, storyId, {
        globals: next === undefined ? rest : { ...rest, [key]: next },
      });
    }, router);
  return [value, set];
}

/**
 * The story is no longer the one that is open: its own globals go. No URL holds them, so a story
 * that is opened again later would otherwise be in a state that nothing on the page explains.
 */
export function leaveStory(router: AnyRouter, storyId: StoryId) {
  const tab = tabOf(router);
  if (tab.session.stories[storyId]) change(tab, withStory(tab.session, storyId, { globals: {} }));
}

/**
 * Several globals at once, by key: what a tool sets. What is held is
 * only what differs from the project's own, as with args: so `undefined`, and the project's own
 * value, both take a key out.
 */
function useSetGlobals(): (patch: Globals) => void {
  const initial = useInitialGlobals();
  const router = useRouter();
  const differs = ([key, value]: [string, unknown]) =>
    value !== undefined && !sameArg(value, initial[key]);
  return (patch) =>
    update(
      ({ globals, ...session }) => ({
        ...session,
        globals: Object.fromEntries(Object.entries({ ...globals, ...patch }).filter(differs)),
      }),
      router,
    );
}

/**
 * The query of a link from this page to another, as a link takes it (`<Link search={…}>`): the globals and everything that is not the
 * session's travel along. Args belong to one story: a link to a story has the args that story has.
 * Which panel is open is read by a story's page alone: a link to a story keeps it, a link to any
 * other page leaves it out.
 *
 * Whoever makes links renders along with everything a link can say, except the args of the story
 * that is open. Those change with every key in a control, and only in the link to that one story:
 * they are read at the moment a link is made, and the URL, which follows them within one gap,
 * renders the links again.
 */
export function useLinkSearch(): (storyId?: StoryId) => Search {
  const url = useUrl();
  const tab = useTab();
  const open = storyOf(url) ?? '';
  // As text, so that it is the same value for as long as it says the same.
  const others = () => {
    const { globals, stories } = tab.session;
    return JSON.stringify(encodeValue([globals, without(stories, open)]));
  };
  useSyncExternalStore(tab.subscribe, others, others);
  const { panel: _, ...elsewhere } = url.search;
  return (storyId) => project(storyId ? url.search : elsewhere, tab.session, storyId);
}

/**
 * For HTML the server made, whose links to the manager's own pages are plain ones: a click on one
 * goes through the router, with the session, as a `<Link>` does. Any other click is the browser's:
 * a link to somewhere else, one that says more than which page (a heading, a panel, args), and one
 * that asks for another tab.
 */
export function useFollowLink(): (event: MouseEvent) => void {
  const router = useRouter();
  const { basename } = useManager();
  return (event) => {
    const link = (event.target as Element).closest('a');
    if (!link || link.origin !== location.origin || link.search || link.hash) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    const to = parseManagerHref(basename, link.href);
    if (!to || to.kind === 'page') return;
    event.preventDefault();
    const storyId = to.kind === 'story' ? to.storyId : undefined;
    void router.navigate({
      to: link.pathname.slice(basename.length),
      search: project({}, tabOf(router).session, storyId),
    });
  };
}

/**
 * The parameters the toolbar draws from: the open story's, or the preview file's where no story is
 * open. The story's answer is the one its page's loader asked for, so it is there when this draws.
 * `problems`: what of the story's could not be read from its text.
 */
export function useToolbarParameters(storyId?: StoryId): {
  parameters: ToolbarParameters;
  /** The globals the story sets itself (`StoryEntry.globals`). */
  globals: Record<string, Json>;
  problems: SourceProblem[];
} {
  const { data: project } = useSuspenseQuery(projectTools);
  const { data: story } = useQuery({
    ...storyAnswer(storyId ?? ''),
    enabled: storyId !== undefined,
  });
  return storyId !== undefined && story
    ? {
        parameters: story.parameters ?? {},
        globals: story.globals ?? {},
        problems: story.problems ?? [],
      }
    : { parameters: project.parameters ?? {}, globals: {}, problems: [] };
}
