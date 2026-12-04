// What the panel shows, worked out from what a run said. Plain data in, plain data out: the run
// in this tab, the rows of the list with the word on the badge, and what each button of the step
// debugger would ask for.
import { foldSteps, type ErrorInfo, type RenderFact, type Step, type StepEntry, type TestFact } from 'sb/contracts';

/** A run of a story's test: the steps it has said, whether it is over, and then how it ended. */
export type Run = { steps: Step[]; over: boolean; failed: boolean; error?: ErrorInfo };

/**
 * The run of the story page in this tab, from what that page has said. Nothing before its first
 * word (`core/render`). Its test is over when the page says how it went (`core/test`), or when
 * the run failed or ended without a test.
 */
export function runOf(render: RenderFact | undefined, entries: StepEntry[], test: TestFact | undefined): Run | undefined {
  if (!render) return undefined;
  const failed = render.phase === 'failed';
  return { steps: foldSteps(entries), over: test !== undefined || failed || render.phase === 'played', failed: failed || test?.status === 'error', error: (failed && render.error) || undefined };
}

/** A step the run in this tab has not come to yet. It is known from the run before. */
type Waiting = Pick<Step, 'id' | 'name' | 'args' | 'parent' | 'subject' | 'waits'> & { status: 'waiting' };
export type Row = (Step | Waiting) & {
  /** How many groups the step is inside of. */
  depth: number;
};

/**
 * The rows of the list. A run that is over shows its own steps. While a run is on its way, the
 * steps it has not come to are those of the last run that finished (`last`): a list does not start
 * empty and grow. A run that is shown as a run (`asRun`) shows them as still waiting. One that is
 * not leaves them as they ended last time: it confirms what the page arrived with, and says so
 * step by step. Without a run in this tab the list is the last run's.
 */
export function rowsOf(run: Run | undefined, last: Step[], asRun: boolean): Row[] {
  const rest = !run || run.over ? [] : last.slice(run.steps.length);
  const steps: (Step | Waiting)[] = !run ? last : [...run.steps, ...(asRun ? rest.map(({ id, name, args, parent, subject, waits }): Waiting => ({ id, name, args, parent, subject, waits, status: 'waiting' })) : rest)];
  const depths = new Map<number, number>();
  return steps.map((step) => {
    const depth = step.parent === undefined ? 0 : (depths.get(step.parent) ?? 0) + 1;
    depths.set(step.id, depth);
    return { ...step, depth };
  });
}

export type View = {
  rows: Row[];
  /** The word on the badge. `paused`: the story page says that a step is held. */
  status: 'pass' | 'fail' | 'runs' | 'paused';
  /** What the run failed with, when no row says it: a play function that threw outside every step, or a story that never got to its test. */
  error?: ErrorInfo;
};

/**
 * What the panel says. `run` is the run in this tab, `last` the last one that finished: this
 * tab's own (which is `run` itself once that is over), or else the server's. A run is shown as a run when somebody watches it (they hold
 * it, or asked for it), or when there is no finished run to show in its place. The run a page
 * starts with is neither: the panel goes on saying how the last finished run went, and each row
 * becomes the new run's when that run gets to it.
 */
export function viewOf(run: Run | undefined, last: Run | undefined, watched: boolean): View {
  const asRun = run !== undefined && !run.over && (watched || !last);
  const rows = rowsOf(run, last?.steps ?? [], asRun);
  if (asRun) return { rows, status: rows.some((row) => row.status === 'held') ? 'paused' : 'runs' };
  const said = rows.some((row) => row.status === 'failed' && row.error);
  return { rows, status: last?.failed ? 'fail' : 'pass', ...(!said && last?.error && { error: last.error }) };
}

/** What a button asks for: where the story is told to hold (`holdOf` in the contracts), and whether it runs again from its start. */
export type Move = { hold: number | undefined; rerun: boolean };

/**
 * The step debugger: what each of its buttons asks for. `hold` is where the story was told to
 * hold: steps up to that one may start. `over`: no run is on its way.
 *
 * The debugger stands before a step that can wait (`waits`), and nowhere else: a step that cannot
 * wait (`getBy`, a plain `expect`) runs on to the next one that can. So every place a button leads
 * to is such a step. Where the run is held, the story page says itself: that step is `held`.
 *
 * The buttons count from where the run was told to hold, not from how far it has come: a second
 * click that comes before the story has followed the first goes one step further all the same.
 */
export function debuggerOf({ rows, over, hold }: { rows: Row[]; over: boolean; hold: number | undefined }) {
  /** The steps the debugger can stand before, as far as the list knows them. */
  const stops = rows.filter((row) => row.waits).map((row) => row.id);
  /** The last step that has started. A run that is over has passed them all. */
  const reached = over ? Infinity : (rows.findLast((row) => row.status !== 'waiting' && row.status !== 'held')?.id ?? 0);
  /** The step the run is held before, or is on its way to be: the first stop it was not told it may start. */
  const standing = hold === undefined || over ? undefined : stops.find((id) => id > hold);
  /** A step back: the last stop that the run, told to hold where it is, has passed. */
  const previous = stops.findLast((id) => id <= (hold ?? reached));
  /** Holds the run before this step. A run that is already past it starts again. */
  const goTo = (id: number): Move => ({ hold: id - 1, rerun: reached >= id });
  return {
    goTo,
    /** Each is `undefined` when there is nothing to do: its button is disabled. */
    start: previous === undefined ? undefined : ({ hold: 0, rerun: true } satisfies Move),
    back: previous === undefined ? undefined : goTo(previous),
    /** The step it stands before runs, and so does everything up to the next stop. */
    forward: standing === undefined ? undefined : ({ hold: standing, rerun: false } satisfies Move),
    end: hold === undefined || over ? undefined : ({ hold: undefined, rerun: false } satisfies Move),
    rerun: { hold: undefined, rerun: true } satisfies Move,
  };
}
