// Which run a fact is of, as plain data in and out: what a tab keeps of the runs its frames say, and
// what a reader gets. This is the one place that says it; `reports.ts` holds the state and the hooks.
//
// A fact is what the run of a story found. It is stale-while-revalidate: the server's last run is
// what a page paints first, so a page arrives complete, and once a run of a frame of this tab that
// shows the story has ended, that run's facts take its place, all of them at once: a fact that run
// did not say is not there. The server's counts only for the story as written (the page holds no
// args or globals of its own), because that is the story the server ran.
//
// A fact of the story itself (`of: 'story'`: its composition, which no page and no run changes) is
// not a finding of a run: it is the newest a run of the tab said, from the moment it says it, else
// the server's, on every page of the story.
//
// Its limit: a reader of a finding and a fact of the story can, while a run is under way, have the
// story's composition of the new run with the findings of the run before.
import type { Json, ReportDef } from '../shared/contracts.ts';

/** What a tab keeps of one story, from the frames that show it. */
export type Kept = {
  /** The facts of the last run that ended, as that run said them. Nothing before a run has ended. */
  ended?: Record<string, Json>;
  /** The newest value of every fact any run said. */
  said: Record<string, Json>;
  /** The run under way: what it has said so far, its streams, and whether it has said its last word. */
  run: { facts: Record<string, Json>; streams: Record<string, Json[]>; over: boolean };
};

const NO_RUN: Kept['run'] = { facts: {}, streams: {}, over: false };
export const NOTHING: Kept = { said: {}, run: NO_RUN };

/** A run starts: it has said nothing yet, and the run that ended before it still counts. */
export const started = (kept: Kept): Kept => ({ ...kept, run: NO_RUN });

/**
 * A report of the run under way. `shownOnly`: the frame shows the story to be read (`SHOWN_ONLY`),
 * and its run is not a test: its end adds what it said to the last run that ended, and is no run of
 * its own.
 */
export function heard(
  kept: Kept,
  { kind, mode }: Pick<ReportDef<unknown>, 'kind' | 'mode'>,
  value: Json,
  { shownOnly = false }: { shownOnly?: boolean } = {},
): Kept {
  if (mode === 'stream') {
    const streams = { ...kept.run.streams, [kind]: [...(kept.run.streams[kind] ?? []), value] };
    return { ...kept, run: { ...kept.run, streams } };
  }
  const said = { ...kept.said, [kind]: value };
  const facts = { ...kept.run.facts, [kind]: value };
  // A run that has ended can still say something of itself (a check, of a page that changed since).
  if (kept.run.over)
    return {
      said,
      ended: kept.ended && { ...kept.ended, [kind]: value },
      run: { ...kept.run, facts },
    };
  if (!isEnd(kind, value)) return { ...kept, said, run: { ...kept.run, facts } };
  const ended = shownOnly ? kept.ended && { ...kept.ended, ...facts } : facts;
  return { said, ended, run: { ...kept.run, facts, over: true } };
}

/** The last word of a run: `core/render` with the phase `played` or `failed`. */
const isEnd = (kind: string, value: Json) =>
  kind === 'core/render' &&
  typeof value === 'object' &&
  value !== null &&
  'phase' in value &&
  (value.phase === 'played' || value.phase === 'failed');

/** What a reader gets of a fact: `server` is what the server's last run said of it. */
export function factOf<T>(
  kept: Kept | undefined,
  { kind, of }: Pick<ReportDef<T>, 'kind' | 'of'>,
  server: T | undefined,
  { written }: { written: boolean },
): T | undefined {
  if (of === 'story') return (kept?.said[kind] as T | undefined) ?? server;
  if (kept?.ended) return kept.ended[kind] as T | undefined;
  return written ? server : undefined;
}
