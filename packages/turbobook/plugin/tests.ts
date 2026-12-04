// The run of stories someone asked for: how far it is, what it keeps, and whether a change asks
// for the next one. Someone is a person at the test widget, a command line or an agent at the same
// endpoints, the static build, and watch mode for the person who switched it on.
//
// This file knows nothing of what runs a story. That is a `Runner`: it is handed stories and hands
// back what each reported. The one there is, is Vitest (`vitest/runner.ts`).
import type { Json, ReportScope, StoryId, TestRun } from '../src/shared/contracts.ts';

/** One thing a story's page reported in its run: the latest of its kind. */
export type Fact = { kind: string; scope: ReportScope; value: Json };

/**
 * Runs these stories, each in a page of its own, and says what each `reported` when its run has
 * ended: its facts, the latest of each kind, or none when the story did not come up. It resolves
 * when all have reported, or when `signal` says to stop: what had not started then does not start.
 * It rejects when there is nothing to run a story in, with why.
 */
export type Runner = (
  storyIds: StoryId[],
  options: {
    signal: AbortSignal;
    reported: (storyId: StoryId, facts: Fact[]) => void;
    /** The stories to take a picture of, too. */
    pictures?: StoryId[];
  },
) => Promise<void>;

type Options = {
  run: Runner;
  /** The revision of what a story's page loads now. Nothing: there is no such story. */
  rev: (storyId: StoryId) => Promise<string | undefined>;
  /** What a run of a story at this revision reported, to keep in place of what was kept of it. */
  keep: (storyId: StoryId, rev: string, facts: Fact[]) => void | Promise<void>;
  /** The run is told of again: it began, it got further, it ended, or watch mode was switched. */
  changed: () => void;
  /** How long the saving has to have stopped before watch mode runs what it reached, in milliseconds. */
  quiet?: number;
};

/** While a run gets further it is told of this often, in milliseconds. Its start and its end are told at once. */
const PROGRESS_MS = 200;
/** A story whose source changed while it ran runs again, this often at most. */
const AGAIN = 2;

export type Tests = ReturnType<typeof createTests>;

export function createTests({ run, rev, keep, changed, quiet = 1_000 }: Options) {
  let state: TestRun = { total: 0, done: 0, running: false, watching: false };
  /** The stories of the run that wait for theirs, and the ones that were handed to the runner and have not reported. */
  const waiting = new Set<StoryId>();
  /** The revision a story was at when it was handed over: `''` while that is still being worked out. */
  const handed = new Map<StoryId, string>();
  /** How often a story of this run ran again because its source changed under it. */
  const again = new Map<StoryId, number>();
  /** The stories of the run that a picture was asked of. */
  const pictured = new Set<StoryId>();
  let stopping: AbortController | undefined;
  let working: Promise<void> | undefined;
  /** What changes reached while watch mode is on, until the saving stops. */
  const reached = new Set<StoryId>();
  let due: NodeJS.Timeout | undefined;
  let telling: NodeJS.Timeout | undefined;

  const tell = () => {
    clearTimeout(telling);
    telling = undefined;
    changed();
  };
  const set = (next: Partial<TestRun>, soon = false) => {
    state = { ...state, ...next };
    if (soon) telling ??= setTimeout(tell, PROGRESS_MS).unref();
    else tell();
  };
  const ended = () => set({ done: state.done + 1 }, true);

  /** A story reported. Its run counts when the story is still what it was when the run was asked for. */
  async function report(storyId: StoryId, facts: Fact[]) {
    const before = handed.get(storyId);
    if (!before) return;
    handed.delete(storyId);
    const now = await rev(storyId);
    // A story that did not come up reports nothing, and what is kept of it stays: `keep` hears of it all the same.
    if (now === before) await keep(storyId, now, facts);
    else if (now !== undefined && (again.get(storyId) ?? 0) < AGAIN && !stopping?.signal.aborted) {
      // A file changed while the story ran. Nobody knows which code the run saw, so it runs again.
      again.set(storyId, (again.get(storyId) ?? 0) + 1);
      return void waiting.add(storyId);
    }
    ended();
  }

  /** What waits is not part of the run any more: a stop, or a runner that cannot run. */
  const drop = () => {
    if (waiting.size > 0) set({ total: state.total - waiting.size }, true);
    waiting.clear();
  };

  async function work(started: number) {
    let error: string | undefined;
    while (waiting.size > 0 && error === undefined) {
      const batch = [...waiting];
      waiting.clear();
      stopping = new AbortController();
      // Handed over at once, so a story asked for again while the revisions are worked out does not join twice.
      for (const storyId of batch) handed.set(storyId, '');
      await Promise.all(
        batch.map(async (storyId) => {
          const at = await rev(storyId);
          if (at !== undefined) return void handed.set(storyId, at);
          // A story that is gone since it was asked for has had its run.
          handed.delete(storyId);
          ended();
        }),
      );
      const reports: Promise<void>[] = [];
      const given = [...handed.keys()];
      await (
        stopping.signal.aborted
          ? Promise.resolve()
          : run(given, {
              signal: stopping.signal,
              pictures: given.filter((storyId) => pictured.has(storyId)),
              reported: (storyId, facts) => void reports.push(report(storyId, facts)),
            })
      ).catch((reason) => {
        error = String((reason as Error)?.message ?? reason);
        drop();
      });
      await Promise.all(reports);
      // What was stopped before it began is not part of the run any more.
      set({ total: state.total - handed.size }, true);
      handed.clear();
    }
    stopping = working = undefined;
    again.clear();
    pictured.clear();
    set({ running: false, ms: Date.now() - started, ...(error !== undefined && { error }) });
  }

  /** Asks for a run of these stories, with a picture of each when `pictures`. While a run is under way they join it. */
  function ask(storyIds: StoryId[], { pictures = false } = {}) {
    if (pictures) for (const storyId of storyIds) pictured.add(storyId);
    const added = [...new Set(storyIds)].filter(
      (storyId) => !waiting.has(storyId) && !handed.has(storyId),
    );
    if (added.length === 0) return;
    for (const storyId of added) waiting.add(storyId);
    if (working) return set({ total: state.total + added.length });
    set({ total: added.length, done: 0, running: true, ms: undefined, error: undefined });
    working = work(Date.now());
  }

  return {
    state: () => state,
    ask,

    /** Stops the run. What waits does not start; what is under way ends by itself. Resolves when the run is over. */
    async stop() {
      drop();
      stopping?.abort();
      await working;
    },

    /** Watch mode: while it is on, a change asks for a run of the stories it reached. */
    watch(watching: boolean) {
      if (!watching) {
        clearTimeout(due);
        reached.clear();
      }
      if (watching !== state.watching) set({ watching });
    },

    /** A change to the source reached these stories. */
    reached(storyIds: StoryId[]) {
      if (!state.watching || storyIds.length === 0) return;
      for (const storyId of storyIds) reached.add(storyId);
      // A file that many stories use would otherwise run all of them after every save.
      clearTimeout(due);
      due = setTimeout(() => {
        const storyIds = [...reached];
        reached.clear();
        ask(storyIds);
      }, quiet).unref();
    },

    /** Resolves when no run is under way. */
    idle: async () => void (await working),

    close() {
      clearTimeout(due);
      clearTimeout(telling);
      waiting.clear();
      stopping?.abort();
    },
  };
}
