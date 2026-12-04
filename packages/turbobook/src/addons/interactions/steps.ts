// What the panel shows, worked out from what a run said. Plain data in, plain data out: the rows
// of the list, and what each button of the step debugger would ask for.
import type { Step } from 'turbobook/contracts';

/** A step the run in this tab has not come to yet. It is known from the run before. */
type Waiting = Pick<Step, 'id' | 'name' | 'args' | 'parent' | 'subject' | 'waits'> & {
  status: 'waiting';
};
export type Row = (Step | Waiting) & {
  /** How many groups the step is inside of. */
  depth: number;
};

/** The run of the story in this tab: the steps it has started, and whether its test is over. */
export type Run = { steps: Step[]; over: boolean };

/**
 * The rows of the list. A run that is over shows its own steps. While a run is on its way, the
 * steps it has not come to are those of the last run that finished (`last`): a list does not start
 * empty and grow. A run somebody is watching (they asked for it, or hold it) shows those steps as
 * still waiting, so the debugger has something to point at. A run nobody asked for, the one a page
 * starts with, leaves them as they ended last time: it confirms what the page arrived with, and
 * says so step by step. Without a run in this tab the list is the last run's, which the server kept.
 */
export function rowsOf(run: Run | undefined, last: Step[], watched: boolean): Row[] {
  const rest = !run || run.over ? [] : last.slice(run.steps.length);
  const steps: (Step | Waiting)[] = !run
    ? last
    : [
        ...run.steps,
        ...(watched
          ? rest.map(({ id, name, args, parent, subject, waits }): Waiting => ({
              id,
              name,
              args,
              parent,
              subject,
              waits,
              status: 'waiting',
            }))
          : rest),
      ];
  const depths = new Map<number, number>();
  return steps.map((step) => {
    const depth = step.parent === undefined ? 0 : (depths.get(step.parent) ?? 0) + 1;
    depths.set(step.id, depth);
    return { ...step, depth };
  });
}

/** A step that other steps happen in. It is running for as long as they are. */
export const isGroup = (step: Pick<Step, 'name'>) =>
  step.name === 'step' || step.name === 'afterEach';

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
 *
 * The buttons count from where the run was told to hold, not from how far it has come: a second
 * click that comes before the story has followed the first goes one step further all the same.
 */
export function debuggerOf({
  run,
  rows,
  pauseAfter,
}: {
  run: Run | undefined;
  rows: Row[];
  pauseAfter: number | undefined;
}) {
  const steps = run?.steps ?? [];
  const started = steps.length;
  const over = !run || run.over;
  const asked = typeof pauseAfter === 'number';
  const held =
    !over &&
    asked &&
    started >= pauseAfter &&
    steps.every((step) => step.status !== 'running' || isGroup(step));
  /** The steps the debugger can stand before, as far as the list knows them. */
  const stops = rows.filter((row) => row.waits).map((row) => row.id);
  /** The step the run stands before, or is on its way to: the first stop after where it was told to hold. Unknown when the list does not reach that far and the run has not come there. */
  const standing =
    asked && !over
      ? (stops.find((id) => id > pauseAfter) ?? (held ? started + 1 : undefined))
      : undefined;
  /** A step back: the last stop that the run, told to hold where it is, has passed. */
  const previous = stops.findLast((id) => id <= (asked ? pauseAfter : over ? Infinity : started));
  /** Holds the next run before this step. A run that is already past it starts again. */
  const goTo = (id: number): Move => ({ pauseAfter: id - 1, rerun: over || started >= id });
  return {
    held,
    /** The step the run is held before: the next one to start. */
    before: held ? started + 1 : undefined,
    goTo,
    /** Each is `undefined` when there is nothing to do: its button is disabled. */
    start: previous === undefined ? undefined : ({ pauseAfter: 0, rerun: true } satisfies Move),
    back: previous === undefined ? undefined : goTo(previous),
    // The step it stands before runs, and so does everything up to the next stop. When the list
    // knows that step and no stop after it, there is nothing left to hold for, and the run is let go.
    forward:
      standing === undefined
        ? undefined
        : ({
            pauseAfter:
              rows.length >= standing && !stops.some((id) => id > standing) ? undefined : standing,
            rerun: false,
          } satisfies Move),
    end: !over && asked ? ({ pauseAfter: undefined, rerun: false } satisfies Move) : undefined,
    rerun: { pauseAfter: undefined, rerun: true } satisfies Move,
  };
}
