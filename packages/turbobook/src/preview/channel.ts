// The story page's half of the protocol, upwards: everything it says goes through `post`, as one
// `postMessage` to its host. Framed, the host is the parent window. Opened alone, `window.parent` is
// the page's own window, so a host that listens on the page itself hears the same messages. A
// document that is its own host, a test in Vitest's page, hears them by `hearAs`.
import {
  encodeValue,
  parseStoryPageUrl,
  storyPageUrl,
  type PageState,
  type StoryId,
  type PreviewChannel,
  type ReportDef,
  type Run,
  type Up,
} from '../shared/contracts.ts';
import { showPage } from '../shared/navigate.ts';

declare global {
  interface Window {
    /** Set by the page's first script (`fail.ts`), which is there before any module. */
    __turbobookPage?: { doc: string; started?: boolean };
  }
}

/** Where Turbobook is served: the page's own path without `/preview/<story id>/`. */
export const base = location.pathname.replace(/\/preview\/[^/]+\/?$/, '');
const here = () => location.pathname + location.search;

const doc = window.__turbobookPage?.doc ?? Math.random().toString(36).slice(2);
let run = 0;
let state: PageState = parseStoryPageUrl(base, here()) ?? { storyId: '', args: {}, globals: {} };
const listeners = new Set<(state: PageState) => void>();

type Body = Up extends infer Message
  ? Message extends Up
    ? Omit<Message, keyof Run | 'turbobook'>
    : never
  : never;
/** Who hears what the page says: its host, the window that holds it. A test in whose page a story runs hears it itself. */
let hear = (message: Up) => window.parent.postMessage(message, '*');
/** A document that is its own host (a test's page) hears the page here, once for the document. */
export const hearAs = (listener: (message: Up) => void) => void (hear = listener);
// The URL is the page's own at this moment, so a host notices a story that rewrote it.
const post = (body: Body) =>
  hear({ turbobook: 2, doc, run, storyId: state.storyId, url: here(), ...body } as Up);

/** A new run starts: every message from here on belongs to it. Returns its number, which every message carries. */
export function startRun(next: PageState) {
  run++;
  speaking = false;
  setState(next);
  return run;
}

/** The same run goes on with other args or globals. */
export function setState(next: PageState) {
  state = next;
  for (const listener of listeners) listener(next);
}

/**
 * `value` is JSON, as the definition's type says. A field that holds a user's value (an arg, a
 * parameter, an argument of a call) is encoded with `encodeValue` by whoever builds the report.
 */
export function report<T>(def: ReportDef<T>, value: T) {
  post({ type: 'report', kind: def.kind, scope: def.scope, mode: def.mode, value: value as never });
}

export const encodeEach = (values: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [key, encodeValue(value)]));

/** The story of this run is on the page: from here on it may ask for another story. */
let speaking = false;
export const storyShown = () => void (speaking = true);

/**
 * A link to another story: the one thing a page asks of its host, which answers by navigating it,
 * with an entry in its history so Back returns here. A page without a host navigates itself. Args
 * and globals are not the page's to ask for: the manager owns them (its URL, Controls, the toolbar).
 */
export function showStory(storyId: StoryId) {
  // Only the story that is on the page speaks. One that is leaving, or still on its way, does not.
  if (!speaking || storyId === state.storyId) return;
  post({ type: 'show', to: storyId });
  if (window.parent === window)
    showPage(window, storyPageUrl(base, { storyId, args: {}, globals: state.globals }), 'push');
}

export function sendKey(event: KeyboardEvent) {
  const { key, code, altKey: alt, ctrlKey: ctrl, metaKey: meta, shiftKey: shift } = event;
  post({ type: 'key', key: { key, code, alt, ctrl, meta, shift } });
}

export const channel: PreviewChannel = {
  report,
  state: () => state,
  run: () => run,
  onState(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
