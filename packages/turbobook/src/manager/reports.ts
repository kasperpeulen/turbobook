// What the story pages in this tab have reported. One store: the frame component feeds it, and
// every view reads it with `useReport` or `useStream`. It holds what a frame that is open says
// about its story, newest run only. For every other story a view has what the server answered.
import { useSyncExternalStore } from 'react';

import { isUp, reports, type Json, type ReportDef, type StoryId } from '../shared/contracts.ts';
import { onKeyDown } from './shortcuts.ts';

declare global {
  interface Window {
    /** Messages that arrived before this module ran: the page's first script keeps them (see `server.tsx`). */
    __turbobookEarly?: MessageEvent[] & { hear: (event: MessageEvent) => void };
  }
}

/** A frame, the story it is meant to show, and the newest run it was heard from. */
type Frame = {
  storyId: StoryId;
  doc?: string;
  run: number;
  onShow: (to: StoryId) => void;
  /** What its story said, while the frame is out of sight: nobody reads it until it is back. */
  aside?: Story;
};
type Story = { facts: Record<string, Json>; streams: Record<string, Json[]> };

const NONE: Json[] = [];
const NOTHING: Story = { facts: {}, streams: {} };
/** A story with one more report: a fact takes the place of the one before it, a stream gets an entry. */
const said = (
  { facts, streams }: Story,
  { kind, mode }: Pick<ReportDef<unknown>, 'kind' | 'mode'>,
  value: Json,
): Story =>
  mode === 'fact'
    ? { facts: { ...facts, [kind]: value }, streams }
    : { facts, streams: { ...streams, [kind]: [...(streams[kind] ?? NONE), value] } };
/**
 * What stays of a story when its next run starts: how it is composed, until that run says it again.
 * Without it the controls would be gone in between, and the field someone types in with them.
 */
const again = (story: Story | undefined): Story => {
  const { kind } = reports.prepared;
  const prepared = story?.facts[kind];
  return prepared === undefined ? NOTHING : { facts: { [kind]: prepared }, streams: {} };
};
const frames = new Map<MessageEventSource, Frame>();
const stories = new Map<StoryId, Story>();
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
    if (frame.aside) return;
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
    // What a run reports replaces what the run before it reported.
    const before = frame.aside ?? stories.get(message.storyId);
    const now = said(newRun ? again(before) : (before ?? NOTHING), message, message.value);
    if (frame.aside) return void (frame.aside = now);
    stories.set(message.storyId, now);
    changed();
  }
  if (message.type === 'show' && !frame.aside) frame.onShow(message.to);
}

/** The stories the canvas went on from while their panels are still open. */
const left = new Set<StoryId>();
/** Their panels are closed too: what they said is dropped. */
export function forgetLeft() {
  const shown = new Set(
    [...frames.values()].flatMap((frame) => (frame.aside ? [] : frame.storyId)),
  );
  for (const storyId of left) if (!shown.has(storyId)) stories.delete(storyId);
  left.clear();
  changed();
}

/**
 * A frame joins, showing `storyId`. From now on its story page is heard, and `onMessage` gets what
 * its newest run says. When the frame shows another story, or leaves, what it said about the last
 * one is dropped: for a story no frame shows, what the server knows counts.
 */
export function listen(page: MessageEventSource, storyId: StoryId, onShow: (to: StoryId) => void) {
  if (!listening) {
    listening = true;
    window.addEventListener('message', receive);
    if (window.__turbobookEarly)
      window.removeEventListener('message', window.__turbobookEarly.hear);
    early = window.__turbobookEarly?.splice(0) ?? [];
    // The frames the server rendered all join now, in one go. What is left then is nobody's.
    queueMicrotask(() => (early = []));
  }
  const frame: Frame = { storyId, run: 0, onShow };
  frames.set(page, frame);
  early.filter((event) => event.source === page).forEach(receive);
  // Unless another frame shows the same story: a docs page can name a story twice.
  const forget = () =>
    [...frames.values()].every(
      (other) => other === frame || other.aside || other.storyId !== frame.storyId,
    ) &&
    stories.delete(frame.storyId) &&
    changed();
  return {
    /** The document the frame was last heard from. */
    doc: () => frame.doc,
    /** `later`: someone still reads what its last story said, until `forgetLeft`. */
    shows(next: StoryId, later = false) {
      if (next === frame.storyId) return;
      if (frame.aside) frame.aside = NOTHING;
      else if (later) left.add(frame.storyId);
      else forget();
      frame.storyId = next;
    },
    /** The frame goes out of sight, or comes back: with what its story said, also what it said meanwhile. */
    aside(is: boolean) {
      if (is === Boolean(frame.aside)) return;
      if (is) {
        frame.aside = stories.get(frame.storyId) ?? NOTHING;
        return void forget();
      }
      stories.set(frame.storyId, frame.aside!);
      frame.aside = undefined;
      changed();
    },
    leave() {
      if (!frame.aside) forget();
      frames.delete(page);
    },
  };
}

/** What this tab knows without a message: a page that loaded and never said anything. A stream gets one more entry. */
export function record<T>(def: ReportDef<T>, storyId: StoryId, value: T) {
  stories.set(storyId, said(stories.get(storyId) ?? NOTHING, def, value as Json));
  changed();
}

/** Empties a stream for this tab, as a "Clear" button does. */
export function clearStream(def: ReportDef<unknown>, storyId: StoryId) {
  const story = stories.get(storyId);
  if (!story?.streams[def.kind]) return;
  stories.set(storyId, { ...story, streams: { ...story.streams, [def.kind]: NONE } });
  changed();
}

/** A fact: its latest value, as the story page sent it. */
export function useReport<T>(def: ReportDef<T>, storyId: StoryId): T | undefined {
  return useSyncExternalStore(
    subscribe,
    () => stories.get(storyId)?.facts[def.kind] as T | undefined,
    () => undefined,
  );
}

/** A stream: every entry of the newest run. */
export function useStream<T>(def: ReportDef<T>, storyId: StoryId): T[] {
  return useSyncExternalStore(
    subscribe,
    () => (stories.get(storyId)?.streams[def.kind] ?? NONE) as T[],
    () => NONE as T[],
  );
}
