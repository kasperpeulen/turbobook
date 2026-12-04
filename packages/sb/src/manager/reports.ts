// What the story pages in this tab have reported. One store: the frame component feeds it, and
// every view reads it with `useReport` or `useStream`. It holds what a frame that is open says
// about its story, newest run only. For every other story a view has what the server answered.
import { useSyncExternalStore } from 'react';

import { isUp, reports, worstStatus, type FactFields, type Json, type RenderFact, type ReportDef, type Status, type StoryId, type Up } from '../shared/contracts.ts';
import { onKeyDown } from './shortcuts.ts';

declare global {
  interface Window {
    /** Messages that arrived before this module ran: the page's first script keeps them (see `server.tsx`). */
    __sbEarly?: MessageEvent[] & { hear: (event: MessageEvent) => void };
  }
}

/** A frame, the story it is meant to show, and the newest run it was heard from. */
type Frame = { storyId: StoryId; doc?: string; run: number; onMessage: (message: Up) => void };
type Story = { facts: Record<string, Json>; streams: Record<string, Json[]> };

const NONE: Json[] = [];
const frames = new Map<MessageEventSource, Frame>();
const stories = new Map<StoryId, Story>();
/** Facts about the project. They are the same whichever story reported them. */
const project: Record<string, Json> = {};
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
  if (!isUp(message) || !event.source) return;
  // A key pressed in a story goes to the manager's shortcuts. It needs no frame: the page that is
  // on its way out when a key is pressed still had the focus.
  if (message.type === 'key') {
    const { key, code, alt, ctrl, meta, shift } = message.key;
    return onKeyDown(new KeyboardEvent('keydown', { key, code, altKey: alt, ctrlKey: ctrl, metaKey: meta, shiftKey: shift }));
  }
  const frame = frames.get(event.source);
  if (!frame) return;
  // A frame's newest run is the only one that counts. What an earlier story still had to say is late.
  if (message.doc === frame.doc && message.run < frame.run) return;
  const newRun = message.doc !== frame.doc || message.run > frame.run;
  frame.doc = message.doc;
  frame.run = message.run;
  if (message.type === 'report') {
    if (message.scope === 'project') project[message.kind] = message.value;
    // The frame was sent on to another story, and this is the last of the one before.
    else if (message.storyId !== frame.storyId) return;
    else {
      // What a run reports replaces what the run before it reported, all of it.
      const { facts, streams } = (!newRun && stories.get(message.storyId)) || { facts: {}, streams: {} };
      stories.set(message.storyId, message.mode === 'fact' ? { facts: { ...facts, [message.kind]: message.value }, streams } : { facts, streams: { ...streams, [message.kind]: [...(streams[message.kind] ?? NONE), message.value] } });
    }
    changed();
  }
  frame.onMessage(message);
}

/**
 * A frame joins, showing `storyId`. From now on its story page is heard, and `onMessage` gets what
 * its newest run says. When the frame shows another story, or leaves, what it said about the last
 * one is dropped: for a story no frame shows, what the server knows counts.
 */
export function listen(page: MessageEventSource, storyId: StoryId, onMessage: (message: Up) => void) {
  if (!listening) {
    listening = true;
    window.addEventListener('message', receive);
    if (window.__sbEarly) window.removeEventListener('message', window.__sbEarly.hear);
    early = window.__sbEarly?.splice(0) ?? [];
    // The frames the server rendered all join now, in one go. What is left then is nobody's.
    queueMicrotask(() => (early = []));
  }
  const frame: Frame = { storyId, run: 0, onMessage };
  frames.set(page, frame);
  early.filter((event) => event.source === page).forEach(receive);
  // Unless another frame shows the same story: a docs page can name a story twice.
  const forget = () => [...frames.values()].every((other) => other === frame || other.storyId !== frame.storyId) && stories.delete(frame.storyId) && changed();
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

/** What this tab knows without a message: a page that loaded and never said anything. */
export function record<T>(def: ReportDef<T>, storyId: StoryId, value: T) {
  const { facts = {}, streams = {} } = stories.get(storyId) ?? {};
  stories.set(storyId, { facts: { ...facts, [def.kind]: value as Json }, streams });
  changed();
}

/** Empties a stream for this tab, as a "Clear" button does. */
export function clearStream(def: ReportDef<unknown>, storyId: StoryId) {
  const story = stories.get(storyId);
  if (!story?.streams[def.kind]) return;
  stories.set(storyId, { ...story, streams: { ...story.streams, [def.kind]: NONE } });
  changed();
}

/** A fact: its latest value, as the story page sent it. A fact about the project needs no story. */
export function useReport<T>(def: ReportDef<T>, storyId?: StoryId): T | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (def.scope === 'project' ? project[def.kind] : stories.get(storyId ?? '')?.facts[def.kind]) as T | undefined,
    () => undefined,
  );
}

/** Every fact the newest run of a story in this tab has stated so far, by kind. */
const useFacts = (storyId?: StoryId) =>
  useSyncExternalStore(
    subscribe,
    () => stories.get(storyId ?? '')?.facts,
    () => undefined,
  );

const fieldsOf = (fact: Json | undefined): FactFields | undefined => {
  const { status, count } = (typeof fact === 'object' && fact !== null ? fact : {}) as FactFields;
  return status !== undefined || count !== undefined ? { status, count } : undefined;
};

/**
 * What the facts of a story say of themselves without their panels: how many, and how it went
 * (`FactFields`), by kind. The story page of this tab says it when its run has; until then it is
 * what the server's run said (`known`, the `facts` of the story's answer).
 */
export function useFactFields(storyId: StoryId, known: Record<string, FactFields>): (kind: string) => FactFields | undefined {
  const facts = useFacts(storyId);
  return (kind) => fieldsOf(facts?.[kind]) ?? known[kind];
}

/**
 * How the newest run of a story in this tab went: the worst status among its facts, as the server
 * works out a story's status from its own run. Nothing while that run is under way: its facts
 * arrive one by one, and the worst of half of them is not how it went.
 */
export function useRunStatus(storyId?: StoryId): Status | undefined {
  const facts = useFacts(storyId);
  const phase = (facts?.[reports.render.kind] as RenderFact | undefined)?.phase;
  return facts && (phase === 'played' || phase === 'failed') ? worstStatus(Object.values(facts)) : undefined;
}

/** A stream: every entry of the newest run. */
export function useStream<T>(def: ReportDef<T>, storyId: StoryId): T[] {
  return useSyncExternalStore(
    subscribe,
    () => (stories.get(storyId)?.streams[def.kind] ?? NONE) as T[],
    () => NONE as T[],
  );
}
