// Which run a fact is of, as plain data in and out: what a tab keeps of the runs its frames say, and
// what a reader gets. This is the one place that says it; `reports.ts` holds the state and the hooks.
//
// A fact is what the run of a story found. The server's last run is what a page paints first, so a
// page arrives complete. A frame of this tab that shows the story then replaces it, fact by fact, as
// its runs say them: a run replaces a fact when it says it, and at its end what it did not say is
// gone. The server's counts only for the story as written (the page holds no args or globals of its
// own), because that is the story the server ran, unless the fact is of the story and not of a run
// (`of: 'story'`: its composition, which no page changes).
//
// Its limit: a reader of two facts can for a moment have them from two runs. While a run is under
// way, a fact it has not said yet is still the one before.
import type { Json, ReportDef } from '../shared/contracts.ts';

/** A fact the frame's last run that ended did not say. */
export const GONE: unique symbol = Symbol('gone');
export type Gone = typeof GONE;

/** What a tab keeps of one story, from the frames that show it. */
export type Kept = {
  /** Every fact the runs said, the last value of each, and `GONE` for one a run that ended did not say. */
  facts: Record<string, Json | Gone>;
  /** The run under way: what it has said so far. Its streams are only its own. */
  run: { facts: Record<string, Json>; streams: Record<string, Json[]> };
};

const NO_RUN: Kept['run'] = { facts: {}, streams: {} };
export const NOTHING: Kept = { facts: {}, run: NO_RUN };

/** A run starts: what the runs before said stays, and the run itself has said nothing yet. */
export const started = (kept: Kept): Kept => ({ facts: kept.facts, run: NO_RUN });

/**
 * A report of the run under way. `shownOnly`: the frame shows the story to be read, and its run is
 * not its test (`SHOWN_ONLY`): its end says nothing about the facts it did not say.
 */
export function heard(
  kept: Kept,
  { kind, mode }: Pick<ReportDef<unknown>, 'kind' | 'mode'>,
  value: Json,
  { shownOnly = false }: { shownOnly?: boolean } = {},
): Kept {
  if (mode === 'stream') {
    const streams = { ...kept.run.streams, [kind]: [...(kept.run.streams[kind] ?? []), value] };
    return { facts: kept.facts, run: { ...kept.run, streams } };
  }
  const run = { ...kept.run, facts: { ...kept.run.facts, [kind]: value } };
  const facts: Kept['facts'] = { ...kept.facts, [kind]: value };
  if (!shownOnly && isEnd(kind, value))
    for (const other of Object.keys(facts)) if (!(other in run.facts)) facts[other] = GONE;
  return { facts, run };
}

/** The last word of a run: `core/render` with the phase `played` or `failed`. */
const isEnd = (kind: string, value: Json) =>
  kind === 'core/render' &&
  typeof value === 'object' &&
  value !== null &&
  'phase' in value &&
  (value.phase === 'played' || value.phase === 'failed');

/**
 * What a reader gets: the tab's when its frame has said it (nothing when a run ended without it),
 * else the server's, when the server's holds for this page.
 */
export function factOf<T>(
  tab: Json | Gone | undefined,
  server: T | undefined,
  { of, written }: { of: ReportDef<T>['of']; written: boolean },
): T | undefined {
  if (tab === GONE) return undefined;
  if (tab !== undefined) return tab as T;
  return of === 'story' || written ? server : undefined;
}
