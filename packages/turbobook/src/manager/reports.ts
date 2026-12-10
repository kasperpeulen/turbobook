// What the story pages in this tab have reported. One store: the frame component feeds it. A view
// reads what a run found with `useFact`, by the rule of `facts.ts` (the server's last run first, then
// the last run of this tab that ended), and the run under way with `useReport` and `useStream`. It
// holds what a frame that is open says about its story; for a story no frame shows, the server's counts.
import { useSyncExternalStore } from 'react';

import { isUp, type Json, type ReportDef, type StoryId } from '../shared/contracts.ts';
import { factOf, heard, NOTHING, started, type Kept } from './facts.ts';
import { usePageState } from './session.ts';
import { onKeyDown } from './shortcuts.ts';

declare global {
  interface Window {
    /** Messages that arrived before this module ran: the page's first script keeps them (see `server.tsx`). */
    __turbobookEarly?: MessageEvent[] & { hear: (event: MessageEvent) => void };
  }
}

/**
 * A frame, the story it is meant to show, and the newest run it was heard from. `shownOnly`: it shows
 * the story to be read (a docs page), and its runs are not tests.
 */
type Frame = {
  storyId: StoryId;
  doc?: string;
  run: number;
  shownOnly: boolean;
  onShow: (to: StoryId) => void;
};

const NONE: Json[] = [];
const frames = new Map<MessageEventSource, Frame>();
const stories = new Map<StoryId, Kept>();
const listeners = new Set<() => void>();
/** What arrived before this tab's own script ran, from pages whose frames have not joined yet. */
let early: MessageEvent[] = [];
let listening = false;

const changed = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function receive(event: MessageEvent) {
  const message: unknown = event.data;
  // Only a frame this tab holds is heard: a message from any other window is nobody's.
  const frame = event.source && frames.get(event.source);
  if (!isUp(message) || !frame) return;
  // A key pressed in a story goes to the manager's shortcuts. Any run of the frame may send it: the
  // page that is on its way out when a key is pressed still had the focus.
  if (message.type === 'key') {
    const { key, code, alt, ctrl, meta, shift } = message.key;
    return onKeyDown(
      new KeyboardEvent('keydown', {
        key,
        code,
        altKey: alt,
        ctrlKey: ctrl,
        metaKey: meta,
        shiftKey: shift,
      }),
    );
  }
  // A frame's newest run is the only one that counts. What an earlier story still had to say is late.
  if (message.doc === frame.doc && message.run < frame.run) return;
  const newRun = message.doc !== frame.doc || message.run > frame.run;
  frame.doc = message.doc;
  frame.run = message.run;
  if (message.type === 'report') {
    // The frame was sent on to another story, and this is the last of the one before.
    if (message.storyId !== frame.storyId) return;
    const kept = stories.get(message.storyId) ?? NOTHING;
    stories.set(
      message.storyId,
      heard(newRun ? started(kept) : kept, message, message.value, frame),
    );
    changed();
  }
  if (message.type === 'show') frame.onShow(message.to);
}

/**
 * A frame joins, showing `storyId`. From now on its story page is heard, and `onMessage` gets what
 * its newest run says. When the frame shows another story, or leaves, what it said about the last
 * one is dropped: for a story no frame shows, what the server knows counts.
 */
export function listen(
  page: MessageEventSource,
  storyId: StoryId,
  onShow: (to: StoryId) => void,
  { shownOnly = false }: { shownOnly?: boolean } = {},
) {
  if (!listening) {
    listening = true;
    window.addEventListener('message', receive);
    if (window.__turbobookEarly)
      window.removeEventListener('message', window.__turbobookEarly.hear);
    early = window.__turbobookEarly?.splice(0) ?? [];
    // The frames the server rendered all join now, in one go. What is left then is nobody's.
    queueMicrotask(() => (early = []));
  }
  const frame: Frame = { storyId, run: 0, shownOnly, onShow };
  frames.set(page, frame);
  early.filter((event) => event.source === page).forEach(receive);
  // Unless another frame shows the same story: a docs page can name a story twice.
  const forget = () =>
    [...frames.values()].every((other) => other === frame || other.storyId !== frame.storyId) &&
    stories.delete(frame.storyId) &&
    changed();
  return {
    /** The document the frame was last heard from. */
    doc: () => frame.doc,
    shows(next: StoryId) {
      if (next === frame.storyId) return;
      forget();
      frame.storyId = next;
    },
    leave() {
      forget();
      frames.delete(page);
    },
  };
}

/** What this tab knows without a message, as a report of the run under way. A story of the manager's own parts says its runs this way. */
export function record<T>(def: ReportDef<T>, storyId: StoryId, value: T) {
  stories.set(storyId, heard(stories.get(storyId) ?? NOTHING, def, value as Json));
  changed();
}

/** A run of the story starts that no message says: a page that loaded and never said anything is a run of its own. */
export function startRun(storyId: StoryId) {
  stories.set(storyId, started(stories.get(storyId) ?? NOTHING));
  changed();
}

/** Empties a stream for this tab, as a "Clear" button does. */
export function clearStream(def: ReportDef<unknown>, storyId: StoryId) {
  const story = stories.get(storyId);
  if (!story?.run.streams[def.kind]) return;
  const run = { ...story.run, streams: { ...story.run.streams, [def.kind]: NONE } };
  stories.set(storyId, { ...story, run });
  changed();
}

/**
 * What the run of a story found, by the rule of `facts.ts`: `server` is what the server's last run
 * said of it (the panel's own answer), until a run of a frame of this tab that shows the story has
 * ended. This is what a panel or a tab shows.
 */
export function useFact<T>(
  def: ReportDef<T>,
  storyId: StoryId,
  server: T | undefined,
): T | undefined {
  const kept = useSyncExternalStore(
    subscribe,
    () => stories.get(storyId),
    () => undefined,
  );
  return factOf(kept, def, server, { written: useWritten(storyId) });
}

/** Whether a page of this story shows it as it is written: with no args or globals of its own. The story the server ran. */
export function useWritten(storyId: StoryId): boolean {
  const { args, globals } = usePageState(storyId);
  return Object.keys(args).length + Object.keys(globals).length === 0;
}

/**
 * What the run under way in this tab's frame has said of a fact so far, and nothing before it says
 * it. For a view that follows a run as it happens (a debugger, the frame's focus and height); what a
 * run found is `useFact`.
 */
export function useReport<T>(def: ReportDef<T>, storyId: StoryId): T | undefined {
  return useSyncExternalStore(
    subscribe,
    () => stories.get(storyId)?.run.facts[def.kind] as T | undefined,
    () => undefined,
  );
}

/** A stream: every entry of the run under way, or of the last one. */
export function useStream<T>(def: ReportDef<T>, storyId: StoryId): T[] {
  return useSyncExternalStore(
    subscribe,
    () => (stories.get(storyId)?.run.streams[def.kind] ?? NONE) as T[],
    () => NONE as T[],
  );
}
