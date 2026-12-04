// The session: what this tab holds. The globals, and for every story the args that replace its own.
//
// It lives in the tab's memory, so a control and the story follow a change at once. The URL of the
// page that is open says the same (`?args=…&globals=…`) a moment later, because a browser lets a
// page write its URL only so often. And the URL is read whenever the router arrives somewhere: a
// page that was just loaded, a link, back and forward. So a link is the whole state, and the
// server renders the page from it.
//
// The router is used in two places here: `useUrl` reads where it is, and `update` writes the query.
import { useSuspenseQuery } from '@tanstack/react-query';
import { defaultParseSearch, useLocation, useRouter, type AnyRouter } from '@tanstack/react-router';
import { useMemo, useSyncExternalStore } from 'react';

import { sameArg } from '../shared/conditions.ts';
import { decodeValue, encodeValue, MANAGER_GAP_MS, pageStateFor, type Args, type Encoded, type Globals, type PageState, type SessionState, type StoryId } from '../shared/contracts.ts';
import { declared } from './read.ts';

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
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

const put = (search: Search, name: Name, value: Record<string, unknown>): Search => ({ ...search, [name]: Object.keys(value).length > 0 ? encodeValue(value) : undefined });

/** The story a manager URL shows, if it shows one: `/story/<id>/<panel>`. */
const storyOf = ({ pathname }: Url): StoryId | undefined => /^\/story\/([^/]+)/.exec(pathname)?.[1];

/** A session in which a story has these args, or these globals of its own. A story with neither is not in it. */
function withStory(session: SessionState, storyId: StoryId, part: { args?: Args; globals?: Globals }): SessionState {
  const { [storyId]: before = { args: {}, globals: {} }, ...stories } = session.stories;
  const story = { ...before, ...part };
  return { ...session, stories: Object.keys(story.args).length + Object.keys(story.globals).length > 0 ? { ...stories, [storyId]: story } : stories };
}
const withArgs = (session: SessionState, storyId: StoryId, args: Args) => withStory(session, storyId, { args });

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

let session: SessionState | undefined;
/** What the URL the router is at says about the session, and what this tab last wrote there itself. */
let at = '';
let written: string | undefined;
let settling: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

/** What a URL says about the session, as text: the same text is the same story, args and globals. */
const said = (url: Url) => JSON.stringify([storyOf(url), url.search.args, url.search.globals]);

/** Where the browser is, read as the router reads it. */
const here = (): Url => ({ pathname: location.pathname.slice(window.__turbobook.basename.length), search: defaultParseSearch(location.search) });

function current(): SessionState {
  if (!session) {
    session = rendered = arrive(EMPTY, here());
    at = said(here());
  }
  return session;
}

/**
 * The session the page was rendered with on the server: what the URL said when the tab first read
 * it. A part of the page that comes to life later than the rest (React does that, part by part)
 * starts from this one, and so from the HTML it finds, and follows the tab's memory from there.
 */
let rendered: SessionState | undefined;
const asRendered = () => (current(), rendered!);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function change(next: SessionState) {
  session = next;
  for (const listener of listeners) listener();
}

// The router arrived at another URL. This is the browser's own event for it (the Navigation API):
// it comes before the router renders, and for a link, back and forward, and a URL that is replaced alike.
if (typeof navigation !== 'undefined') {
  navigation.addEventListener('currententrychange', () => {
    if (!session) return;
    const before = at;
    const url = here();
    at = said(url);
    // This tab's own write coming back, which may be older than what has been typed since.
    if (at === written) return void (written = undefined);
    // A URL that says what the last one said (another panel, another tag filter) was not made to change the session.
    if (at === before) return;
    // A link made from the session, as the sidebar's are, says nothing the session does not hold already.
    if (at !== said({ ...url, search: project(url.search, session, storyOf(url)) })) change(arrive(session, url));
  });
}

/**
 * The session changes, and the URL follows once it has been still for one gap: a browser refuses,
 * or silently drops, a URL that is written too often, and a key that is held down or a slider
 * changes the session thirty to sixty times a second. So two writes are never closer than the
 * contract's gap, and the last value is always written.
 */
function update(next: (session: SessionState) => SessionState, router: AnyRouter) {
  change(next(current()));
  clearTimeout(settling);
  settling = setTimeout(() => {
    // Whatever page is open by now: its URL gets what the session says of it.
    const url = here();
    const search = project(url.search, current(), storyOf(url));
    const text = said({ ...url, search });
    if (text === at) return;
    written = text;
    void router.navigate({ to: '.', search, hash: true, replace: true, resetScroll: false });
  }, MANAGER_GAP_MS);
}

// ─────────────────────────────────────────── For components ───────────────────────────────────────────

/** Where the router is. The query is the same object for as long as it says the same. */
function useUrl(): Url {
  const pathname = useLocation({ select: (location) => location.pathname });
  const search = useLocation({ select: (location) => location.search as Search });
  return useMemo(() => ({ pathname, search }), [pathname, search]);
}

export function useSession(): SessionState {
  const url = useUrl();
  const asked = useMemo(() => arrive(EMPTY, url), [url]);
  // The browser starts from the URL the server rendered, so the first render is the same on both.
  return useSyncExternalStore(subscribe, current, typeof window === 'undefined' ? () => asked : asRendered);
}

/**
 * What a page of this story is given: the globals and the story's args. `own` adds the story's
 * own globals. Those are not for sharing, so only the canvas asks for them, which shows the story
 * that is open. A link to the story's page and a frame on a docs page do not.
 */
export function usePageState(storyId: StoryId, { own = false } = {}): PageState {
  const session = useSession();
  const state = pageStateFor(session, storyId);
  return own ? state : { ...state, globals: session.globals };
}

/** The args that replace a story's own, a way to set some, and a way to take some of them, or all, out again. */
export function useArgs(storyId: StoryId): [args: Args, setArgs: (patch: Args) => void, resetArgs: (names?: string[]) => void] {
  const { args } = usePageState(storyId);
  const router = useRouter();
  const replace = (next: (args: Args) => Args) => update((session) => withArgs(session, storyId, next(session.stories[storyId]?.args ?? {})), router);
  return [args, (patch) => replace((args) => ({ ...args, ...patch })), (names) => replace((args) => (names ? Object.fromEntries(Object.entries(args).filter(([name]) => !names.includes(name))) : {}))];
}

/**
 * What a global is while the session does not hold it: the project's own value. The root's loader
 * has asked for them, and everything that reads a global is drawn under the root.
 */
const useInitialGlobals = (): Globals => useSuspenseQuery(declared).data.initialGlobals;

/**
 * The globals the session holds. Whoever reads only these does not render when an arg changes,
 * which is at every key in a control: a change of args keeps the object the globals are in.
 */
function useHeldGlobals(): Globals {
  const url = useUrl();
  const asked = useMemo(() => arrive(EMPTY, url).globals, [url]);
  return useSyncExternalStore(subscribe, () => current().globals, typeof window === 'undefined' ? () => asked : () => asRendered().globals);
}

/** Every global as a story sees it: the project's own, with the session's on top. */
export function useGlobals(): Globals {
  const initial = useInitialGlobals();
  const globals = useHeldGlobals();
  return useMemo(() => ({ ...initial, ...globals }), [initial, globals]);
}

/**
 * One global: its value, which is the project's own while the session does not hold it, and a way
 * to set it. (A link can name a value that is the project's own. It is held until a global is set.)
 */
export function useGlobal<T>(key: string): [value: T | undefined, setGlobal: (value: T | undefined) => void] {
  const initial = useInitialGlobals();
  const globals = useHeldGlobals();
  const setGlobals = useSetGlobals();
  return [(key in globals ? globals[key] : initial[key]) as T | undefined, (value) => setGlobals({ [key]: value })];
}

/**
 * A global of one story's own: addon state that belongs to that story and is not for sharing,
 * such as the step its debugger stands at. The story in the canvas sees it on top of the session's
 * globals. It is in the tab's memory and in the URL of the canvas's frame, and in no URL of the
 * manager or link to the story, so the server never renders with it. `undefined` takes it out,
 * and it lasts while the story is open (`leaveStory`).
 */
export function useStoryGlobal<T>(storyId: StoryId, key: string): [value: T | undefined, setGlobal: (value: T | undefined) => void] {
  const value = useSession().stories[storyId]?.globals[key] as T | undefined;
  const router = useRouter();
  const set = (next: T | undefined) =>
    update((session) => {
      const { [key]: _, ...rest } = session.stories[storyId]?.globals ?? {};
      return withStory(session, storyId, { globals: next === undefined ? rest : { ...rest, [key]: next } });
    }, router);
  return [value, set];
}

/**
 * The story is no longer the one that is open: its own globals go. No URL holds them, so a story
 * that is opened again later would otherwise be in a state that nothing on the page explains.
 */
export function leaveStory(storyId: StoryId) {
  if (session?.stories[storyId]) change(withStory(session, storyId, { globals: {} }));
}

/**
 * Several globals at once, by key: a tool sets one, a story page asks for some. What is held is
 * only what differs from the project's own, as with args: so `undefined`, and the project's own
 * value, both take a key out.
 */
export function useSetGlobals(): (patch: Globals) => void {
  const initial = useInitialGlobals();
  const router = useRouter();
  const differs = ([key, value]: [string, unknown]) => value !== undefined && !sameArg(value, initial[key]);
  return (patch) => update(({ globals, ...session }) => ({ ...session, globals: Object.fromEntries(Object.entries({ ...globals, ...patch }).filter(differs)) }), router);
}

/**
 * The query of a link from this page to another, as a link takes it (`<Link search={…}>`): the globals and everything that is not the
 * session's travel along. Args belong to one story: a link to a story has the args that story has.
 *
 * Whoever makes links renders along with everything a link can say, except the args of the story
 * that is open. Those change with every key in a control, and only in the link to that one story:
 * they are read at the moment a link is made, and the URL, which follows them within one gap,
 * renders the links again.
 */
export function useLinkSearch(): (storyId?: StoryId) => Search {
  const url = useUrl();
  const asked = useMemo(() => arrive(EMPTY, url), [url]);
  const session = () => (typeof window === 'undefined' ? asked : current());
  const open = storyOf(url) ?? '';
  // As text, so that it is the same value for as long as it says the same.
  const others = () => {
    const { globals, stories: { [open]: _, ...stories } } = session();
    return JSON.stringify(encodeValue([globals, stories]));
  };
  useSyncExternalStore(subscribe, others, others);
  const bare = project(url.search, session());
  return (storyId) => (storyId && session().stories[storyId] ? project(url.search, session(), storyId) : bare);
}
