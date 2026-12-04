// The session: what this tab holds. The globals, and for every story the args that replace its own.
//
// It lives in the tab's memory, so a control and the story follow a change at once. The URL of the
// page that is open says the same (`?args=…&globals=…`) a moment later, because a browser lets a
// page write its URL only so often. And the URL is read whenever the router arrives somewhere: a
// page that was just loaded, a link, back and forward. So a link is the whole state, and the
// server renders the page from it.
import { useMemo, useSyncExternalStore } from 'react';
import { useLocation, useNavigate, useRouteLoaderData, type NavigateFunction } from 'react-router';

import { sameArg } from '../shared/conditions.ts';
import { decodeValue, encodeValue, MANAGER_GAP_MS, pageStateFor, type Args, type Globals, type PageState, type SessionState, type StoryId } from '../shared/contracts.ts';
import type { RootData } from './routes/root.loader.ts';

type Url = { pathname: string; search: string };
/** The session's two parameters of the manager's URL. Every other parameter belongs to someone else and is left as it is. */
type Name = 'args' | 'globals';

// The contract writes these two parameters in `managerHref`, for a URL that has nothing else in its
// query and no panel in its path. The manager's URL has both today, so they are read and written
// here, one at a time, with the contract's encoding.
function read(search: string, name: Name): Record<string, unknown> {
  try {
    const value = decodeValue(JSON.parse(new URLSearchParams(search).get(name) ?? '{}'));
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    // A link someone edited by hand.
    return {};
  }
}

function put(params: URLSearchParams, name: Name, value: Record<string, unknown>) {
  if (Object.keys(value).length > 0) params.set(name, JSON.stringify(encodeValue(value)));
  else params.delete(name);
}

/** The story a manager URL shows, if it shows one: `<base>/story/<id>/<panel>`. */
const storyOf = ({ pathname }: Url, basename: string): StoryId | undefined => /^\/story\/([^/]+)/.exec(pathname.slice(basename.length))?.[1];

/** A session in which a story has these args. A story without any is not in it. */
function withArgs(session: SessionState, storyId: StoryId, args: Args): SessionState {
  const { [storyId]: _, ...stories } = session.stories;
  return { ...session, stories: Object.keys(args).length > 0 ? { ...stories, [storyId]: { args, globals: {} } } : stories };
}

/** The session after arriving at a URL: the globals are the URL's, and so are the args of the story it shows. */
function arrive(session: SessionState, url: Url, basename: string): SessionState {
  const storyId = storyOf(url, basename);
  const next = { ...session, globals: read(url.search, 'globals') };
  return storyId ? withArgs(next, storyId, read(url.search, 'args')) : next;
}

/** A query with the session written into it: the globals, and the args of the story the link leads to. */
function project(search: string, { globals, stories }: SessionState, storyId?: StoryId): string {
  const params = new URLSearchParams(search);
  put(params, 'args', (storyId && stories[storyId]?.args) || {});
  put(params, 'globals', globals);
  return params.size > 0 ? `?${params}` : '';
}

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
function said(url: Url) {
  const params = new URLSearchParams(url.search);
  return JSON.stringify([storyOf(url, window.__sb.basename), params.get('args'), params.get('globals')]);
}

function current(): SessionState {
  if (!session) {
    session = arrive(EMPTY, location, window.__sb.basename);
    at = said(location);
  }
  return session;
}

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
    at = said(location);
    // This tab's own write coming back, which may be older than what has been typed since.
    if (at === written) return void (written = undefined);
    // A URL that says what the last one said (another panel, another tag filter) was not made to change the session.
    if (at === before) return;
    // A link made from the session, as the sidebar's are, says nothing the session does not hold already.
    const { pathname, search } = location;
    if (at !== said({ pathname, search: project(search, session, storyOf(location, window.__sb.basename)) })) change(arrive(session, location, window.__sb.basename));
  });
}

/**
 * The session changes, and the URL follows once it has been still for one gap: a browser refuses,
 * or silently drops, a URL that is written too often, and a key that is held down or a slider
 * changes the session thirty to sixty times a second. So two writes are never closer than the
 * contract's gap, and the last value is always written.
 */
function update(next: (session: SessionState) => SessionState, navigate: NavigateFunction) {
  change(next(current()));
  clearTimeout(settling);
  settling = setTimeout(() => {
    // Whatever page is open by now: its URL gets what the session says of it.
    const search = project(location.search, current(), storyOf(location, window.__sb.basename));
    const text = said({ pathname: location.pathname, search });
    if (text === at) return;
    written = text;
    navigate({ search }, { replace: true, preventScrollReset: true });
  }, MANAGER_GAP_MS);
}

// ─────────────────────────────────────────── For components ───────────────────────────────────────────

export function useSession(): SessionState {
  const { pathname, search } = useLocation();
  const asked = useMemo(() => arrive(EMPTY, { pathname, search }, ''), [pathname, search]);
  // The browser starts from the URL the server rendered, so the first render is the same on both.
  return useSyncExternalStore(subscribe, current, typeof window === 'undefined' ? () => asked : current);
}

/** What a frame of this story is given: the globals and the story's args. */
export const usePageState = (storyId: StoryId): PageState => pageStateFor(useSession(), storyId);

/** The args that replace a story's own, a way to set some, and a way to take some of them, or all, out again. */
export function useArgs(storyId: StoryId): [args: Args, setArgs: (patch: Args) => void, resetArgs: (names?: string[]) => void] {
  const { args } = usePageState(storyId);
  const navigate = useNavigate();
  const replace = (next: (args: Args) => Args) => update((session) => withArgs(session, storyId, next(session.stories[storyId]?.args ?? {})), navigate);
  return [args, (patch) => replace((args) => ({ ...args, ...patch })), (names) => replace((args) => (names ? Object.fromEntries(Object.entries(args).filter(([name]) => !names.includes(name))) : {}))];
}

/**
 * What a global is while the session does not hold it: the project's own value. The root's loader
 * has them, and everything that reads a global is drawn under the root.
 */
const useInitialGlobals = (): Globals => useRouteLoaderData<RootData>('root')!.declared.initialGlobals;

/**
 * The globals the session holds. Whoever reads only these does not render when an arg changes,
 * which is at every key in a control: a change of args keeps the object the globals are in.
 */
function useHeldGlobals(): Globals {
  const { pathname, search } = useLocation();
  const asked = useMemo(() => arrive(EMPTY, { pathname, search }, '').globals, [pathname, search]);
  const held = () => current().globals;
  return useSyncExternalStore(subscribe, held, typeof window === 'undefined' ? () => asked : held);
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
 * Several globals at once, by key: a tool sets one, a story page asks for some. What is held is
 * only what differs from the project's own, as with args: so `undefined`, and the project's own
 * value, both take a key out.
 */
export function useSetGlobals(): (patch: Globals) => void {
  const initial = useInitialGlobals();
  const navigate = useNavigate();
  const differs = ([key, value]: [string, unknown]) => value !== undefined && !sameArg(value, initial[key]);
  return (patch) => update(({ globals, ...session }) => ({ ...session, globals: Object.fromEntries(Object.entries({ ...globals, ...patch }).filter(differs)) }), navigate);
}

/**
 * The query of a link from this page to another: the globals and everything that is not the
 * session's travel along. Args belong to one story: a link to a story has the args that story has.
 *
 * Whoever makes links renders along with everything a link can say, except the args of the story
 * that is open. Those change with every key in a control, and only in the link to that one story:
 * they are read at the moment a link is made, and the URL, which follows them within one gap,
 * renders the links again.
 */
export function useLinkSearch(): (storyId?: StoryId) => string {
  const { pathname, search } = useLocation();
  const asked = useMemo(() => arrive(EMPTY, { pathname, search }, ''), [pathname, search]);
  const session = () => (typeof window === 'undefined' ? asked : current());
  const open = storyOf({ pathname, search }, '') ?? '';
  // As text, so that it is the same value for as long as it says the same.
  const others = () => {
    const { globals, stories: { [open]: _, ...stories } } = session();
    return JSON.stringify(encodeValue([globals, stories]));
  };
  useSyncExternalStore(subscribe, others, others);
  const bare = project(search, session());
  return (storyId) => (storyId && session().stories[storyId] ? project(search, session(), storyId) : bare);
}
