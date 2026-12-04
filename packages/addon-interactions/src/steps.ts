// What the panel shows, worked out from what a run said. Plain data in, plain data out: the rows
// of the list, and what each button of the step debugger would ask for.
import type { Step } from 'sb/contracts';

/** `waiting`: the run in this tab has not come to this step yet. It is known from the run before. */
export type Row = (Step | (Omit<Step, 'status' | 'ms' | 'error'> & { status: 'waiting' })) & {
  /** How many groups the step is inside of. */
  depth: number;
};

/** The run of the story in this tab: the steps it has started, and whether its test is over. */
export type Run = { steps: Step[]; over: boolean };

/**
 * The rows of the list. A run that is over shows its own steps. While a run is on its way, the
 * steps it has not come to are the ones of the last run that finished (`last`), still waiting: a
 * list does not start empty and grow, and the debugger has something to point at. Without a run in
 * this tab the list is the last run's, which the server kept.
 */
export function rowsOf(run: Run | undefined, last: Step[]): Row[] {
  const steps: (Step | Row)[] = !run ? last : run.over ? run.steps : [...run.steps, ...last.slice(run.steps.length).map(({ id, name, args, parent, subject, waits }) => ({ id, name, args, parent, subject, waits, status: 'waiting' as const, depth: 0 }))];
  const depths = new Map<number, number>();
  return steps.map((step) => {
    const depth = step.parent === undefined ? 0 : (depths.get(step.parent) ?? 0) + 1;
    depths.set(step.id, depth);
    return { ...step, depth };
  });
}

/** A step that other steps happen in. It is running for as long as they are. */
export const isGroup = (step: Pick<Step, 'name'>) => step.name === 'step' || step.name === 'afterEach';

/** What a button asks for: the story's `pauseAfter` global, and whether the story runs again from its start. */
export type Move = { pauseAfter: number | undefined; rerun: boolean };

/**
 * The step debugger, from what is known in the tab. The story page says nothing about holding: it
 * is told where to hold (the global `pauseAfter`) and reports its steps. So the run is holding
 * when it was told to, has come that far, is not in the middle of a step, and is not over.
 *
 * The debugger stands before a step that can wait (`waits`), and nowhere else: a step that cannot
 * wait (`getBy`, a plain `expect`) runs on to the next one that can. So every place a button leads
 * to is such a step, and `before` is where the run really stands, not where it was sent.
 */
export function debuggerOf({ run, rows, pauseAfter }: { run: Run | undefined; rows: Row[]; pauseAfter: number | undefined }) {
  const steps = run?.steps ?? [];
  const started = steps.length;
  const over = !run || run.over;
  const asked = typeof pauseAfter === 'number';
  const held = !over && asked && started >= pauseAfter && steps.every((step) => step.status !== 'running' || isGroup(step));
  /** The last step the run could have been held before: going there is a step back. */
  const previous = (over ? rows : steps).findLast((step) => step.waits)?.id;
  /** Holds the next run before this step. A run that is already past it starts again. */
  const goTo = (id: number): Move => ({ pauseAfter: id - 1, rerun: over || started >= id });
  // Forward: the step it is held before runs, and so does everything up to the next step that can
  // wait. When the list says there is no such step, there is nothing left to hold for.
  const ahead = rows.slice(started + 1);
  const forward: Move = { pauseAfter: rows.length > started && !ahead.some((row) => row.waits) ? undefined : started + 1, rerun: false };
  return {
    held,
    /** The step the run is held before: the next one to start. */
    before: held ? started + 1 : undefined,
    goTo,
    /** Each is `undefined` when there is nothing to do: its button is disabled. */
    start: previous === undefined ? undefined : ({ pauseAfter: 0, rerun: true } satisfies Move),
    back: previous === undefined ? undefined : goTo(previous),
    forward: held ? forward : undefined,
    end: !over && asked ? ({ pauseAfter: undefined, rerun: false } satisfies Move) : undefined,
    rerun: { pauseAfter: undefined, rerun: true } satisfies Move,
  };
}
