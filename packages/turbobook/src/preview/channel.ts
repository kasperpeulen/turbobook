// The story page's half of the protocol, upwards: everything it says goes through `post`, as one
// `postMessage` to its host. Framed, the host is the parent window. Opened alone, `window.parent` is
// the page's own window, so a host that listens on the page itself (the server's collector, a test
// runner) hears the same messages.
import { encodeValue, parseStoryPageUrl, storyPageUrl, type PageState, type PreviewChannel, type ReportDef, type Run, type Up } from '../shared/contracts.ts';
import { showPage } from '../shared/navigate.ts';

declare global {
  interface Window {
    /** Set by the page's first script (`fail.js`), which is there before any module. */
    __turbobookPage?: { doc: string; started?: boolean };
  }
}

/** Where Turbobook is served: the page's own path without `/preview/<story id>/`. */
export const base = location.pathname.replace(/\/preview\/[^/]+\/?$/, '');
const here = () => location.pathname + location.search;

const doc = window.__turbobookPage?.doc ?? Math.random().toString(36).slice(2);
let run = 0;
let state: PageState = parseStoryPageUrl(base, here()) ?? { storyId: '', args: {}, globals: {} };
/** What the page has asked for since the last state it was given. A second proposal builds on the first. */
let proposed: PageState | undefined;
const listeners = new Set<(state: PageState) => void>();

type Body = Up extends infer Message ? (Message extends Up ? Omit<Message, keyof Run | 'turbobook'> : never) : never;
// The URL is the page's own at this moment, so a host notices a story that rewrote it.
const post = (body: Body) => window.parent.postMessage({ turbobook: 2, doc, run, storyId: state.storyId, url: here(), ...body } as Up, '*');

/** A new run starts: every message from here on belongs to it. */
export function startRun(next: PageState) {
  run++;
  speaking = false;
  ahead.length = 0;
  setState(next);
}

/** The same run goes on with other args or globals. */
export function setState(next: PageState) {
  state = next;
  proposed = undefined;
  for (const listener of listeners) listener(next);
}

/**
 * `value` is JSON, as the definition's type says. A field that holds a user's value (an arg, a
 * parameter, an argument of a call) is encoded with `encodeValue` by whoever builds the report.
 */
export function report<T>(def: ReportDef<T>, value: T) {
  post({ type: 'report', kind: def.kind, scope: def.scope, mode: def.mode, value: value as never });
}

/** A frame of the page: what was just rendered has been laid out and painted. */
const painted = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

/** The run's last word: see `settled` in the contracts. A run that was replaced in the meantime says nothing. */
export async function settle(last: () => void) {
  const mine = run;
  if (document.readyState !== 'complete') await new Promise((resolve) => addEventListener('load', resolve, { once: true }));
  // A font is asked for when text that uses it is laid out, which a browser does when it gets to
  // it. So the page is laid out now, by asking for a size; then the fonts that asked for; then a
  // frame in which it is painted with them.
  document.body.getBoundingClientRect();
  await document.fonts.ready;
  await painted();
  if (mine !== run) return;
  // The page measures itself once more, by hand: a ResizeObserver says nothing when the size is
  // back at the one it last told, which happens when a story arrives in a document that held another.
  last();
  post({ type: 'settled' });
}

export const encodeEach = (values: Record<string, unknown>) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, encodeValue(value)]));

/**
 * Asks for another page state. `args` are all the overrides of the story, whole: leaving one out
 * removes it. `globals` are a change by key, and `undefined` takes a key out. A host answers by
 * navigating the page. A page without a host navigates itself.
 */
export function propose(change: Partial<PageState>, { history = 'replace' }: { history?: 'replace' | 'push' } = {}) {
  // Only the story that is on the page speaks. One that is leaving, or still on its way, does not.
  if (!speaking) return;
  const from = proposed ?? state;
  const globals = Object.fromEntries(Object.entries({ ...from.globals, ...change.globals }).filter(([, value]) => value !== undefined));
  post({ type: 'propose', state: { ...(change.storyId && { storyId: change.storyId }), ...(change.args && { args: encodeEach(change.args) }), ...(change.globals && { globals: encodeEach(change.globals) }) }, history });
  // Another story starts with its own args. Until the host goes there, the page's state is what it was.
  if (change.storyId && change.storyId !== from.storyId) {
    if (window.parent === window) showPage(window, storyPageUrl(base, { storyId: change.storyId, args: change.args ?? {}, globals }), history);
    return;
  }
  proposed = { storyId: from.storyId, args: change.args ?? from.args, globals };
  if (window.parent === window) return showPage(window, storyPageUrl(base, proposed), history);
  // With a host the answer takes a moment, and an input that shows an arg cannot wait for it: the
  // next key would be typed into the old value. So the page shows what it asked for at once, and
  // knows the host's answer for what it is when it comes.
  ahead.push(storyPageUrl(base, proposed));
  showProposal?.(proposed);
}

/** The story of this run is on the page: from here on it may ask for another state. */
let speaking = false;
export const storyShown = () => void (speaking = true);

/** The states the page asked for and shows already, which its host has not answered yet. */
const ahead: string[] = [];
let showProposal: ((state: PageState) => void) | undefined;
/** The page's script says how a state is shown without a navigation. */
export const onProposal = (show: (state: PageState) => void) => void (showProposal = show);

/**
 * The host navigates the page to `url`. False when that only brings what the page asked for
 * earlier, while it has asked for more since: the page is ahead of it, and stays there. Anything
 * else is the host's word, and what the page was still waiting for is forgotten.
 */
export function answered(url: string) {
  const asked = ahead.lastIndexOf(url);
  ahead.splice(0, asked + 1 || ahead.length);
  return asked < 0 || ahead.length === 0;
}

export function sendKey(event: KeyboardEvent) {
  const { key, code, altKey: alt, ctrlKey: ctrl, metaKey: meta, shiftKey: shift } = event;
  post({ type: 'key', key: { key, code, alt, ctrl, meta, shift } });
}

export const channel: PreviewChannel = {
  report,
  propose,
  state: () => state,
  onState(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

/** For a story that changes its own args: `onChange={(checked) => updateArgs({ checked })}`. */
export const updateArgs = (patch: PageState['args']) => propose({ args: { ...(proposed ?? state).args, ...patch } });
/** A change by key. `undefined` takes a global out. */
export const updateGlobals = (patch: PageState['globals']) => propose({ globals: patch });
/** A link to another story. The host adds an entry to its history, so Back returns here. */
export const showStory = (storyId: string) => propose({ storyId }, { history: 'push' });
