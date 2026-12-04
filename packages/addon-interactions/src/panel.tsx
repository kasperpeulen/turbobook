import { CheckIcon, FastForwardIcon, PlayBackIcon, PlayIcon, PlayNextIcon, RewindIcon, StopAltIcon, SyncIcon } from '@storybook/icons';
import { memo, useEffect, useEffectEvent, useMemo, useRef, useState, type MouseEvent, type ReactElement } from 'react';
import { PAUSE_AFTER, reports, type ErrorInfo, type SourceLocation, type TestFact } from 'sb/contracts';
import { api, cn, read, rerun, Tool, useOpenInEditor, useParams, useReport, useStoryGlobal, useStream, useSuspenseQuery, type LoaderArgs } from 'sb/manager';

import type server from './api.ts';
import { debuggerOf, runOf, viewOf, type Move, type Row, type Run } from './steps.ts';
import { Call } from './value.tsx';

/** The test of a story as the server's last run left it. The loader and the panel ask for it with these words. */
const interactions = (storyId: string) => read(api<typeof server>().interactions[':storyId'], { param: { storyId } });
/** The story itself: the core's answer, which the story's page has asked for already. */
const story = (storyId: string) => read(api().story[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) => Promise.all([context.queryClient.fetchQuery(interactions(params.storyId)), context.queryClient.fetchQuery(story(params.storyId))]);

/** The server's last run of the story, as the page arrived with it. Nothing: the story has no test, or the server has not run it. */
const servedRun = ({ test, error }: { test: TestFact | null; error: ErrorInfo | null }): Run | undefined =>
  test || error ? { steps: test?.steps ?? [], over: true, failed: test?.status === 'error' || error !== null, error: error ?? undefined } : undefined;

/**
 * The Interactions panel. Three things say what it shows:
 *   the server      the steps of the last run it kept, so a page arrives with the list
 *   the story page  of this tab: its run as it happens, step by step (the stream `core/steps`),
 *                   with the step it is held before
 *   the session     where the step debugger told it to hold (`PAUSE_AFTER`)
 * What the list is and what each button does is worked out in `steps.ts`.
 */
export default function InteractionsPanel() {
  const { storyId } = useParams();
  const { data } = useSuspenseQuery(interactions(storyId));
  const { data: entry } = useSuspenseQuery(story(storyId));
  const tested = (useReport(reports.prepared, storyId) ?? entry.prepared)?.tested;

  // The run of this tab, and the last run that finished: this tab's own, and before it has one,
  // the server's. A run that starts takes the facts of the one before away, so the panel keeps
  // how that one ended.
  const render = useReport(reports.render, storyId);
  const entries = useStream(reports.steps, storyId);
  const test = useReport(reports.test, storyId);
  const run = useMemo(() => runOf(render, entries, test), [render, entries, test]);
  const [kept, keep] = useState<{ storyId: string; run: Run }>();
  if (run?.over && kept?.run !== run) keep({ storyId, run });
  const last = (run?.over ? run : kept?.storyId === storyId ? kept.run : undefined) ?? servedRun(data);
  const live = run !== undefined && !run.over;

  // A run is watched when someone holds it, or asked for it here. The run a page starts with is not.
  const [hold, setHold] = useStoryGlobal<number>(storyId, PAUSE_AFTER);
  const [asked, ask] = useState<string>();
  const { rows, status, error } = viewOf(run, last, hold !== undefined || asked === storyId);
  const debug = debuggerOf({ rows, over: !live, hold });
  const move = ({ hold, rerun: again }: Move) => {
    ask(storyId);
    setHold(hold);
    if (again) rerun();
  };
  // A run that is over holds nothing: a hold it never came to (this time it had fewer steps) goes with it.
  const ended = run?.over === true;
  const letGo = useEffectEvent(() => hold !== undefined && setHold(undefined));
  console.log('DBG render', ended, hold, render?.phase);
  useEffect(() => {
    console.log('DBG effect', ended, hold);
    if (ended) letGo();
  }, [storyId, ended]);

  if (tested === false && rows.length === 0) {
    return (
      <div className="text-muted-foreground px-5 py-8 text-center text-[13px]" data-testid="interactions">
        <p className="text-foreground font-bold">This story has no test</p>
        <p className="mt-1">
          Give it a <code className="border-border bg-muted rounded-sm border px-1 py-0.5 text-[12px]">play</code> function, and what it does is listed here, step by step.
        </p>
      </div>
    );
  }
  // Nothing is said about a story before anything is known about its test.
  if (rows.length === 0 && !last && !(live && tested)) return <div data-testid="interactions" />;

  return (
    <div data-testid="interactions" data-status={status}>
      <div className="border-border bg-muted sticky top-0 z-10 flex h-10 items-center gap-1.5 border-b px-[15px]" role="toolbar" aria-label="Test playback controls">
        <span className={cn('w-[76px] rounded-sm py-1 text-center text-[11px] leading-none font-bold tracking-[3px] text-white uppercase', BADGE[status])} data-testid="test-status">
          {status}
        </span>
        <span className="bg-border mx-1.5 h-5 w-px" />
        <Control label="Go to start" move={debug.start} onMove={move}>
          <RewindIcon />
        </Control>
        <Control label="Go back" move={debug.back} onMove={move}>
          <PlayBackIcon />
        </Control>
        <Control label="Go forward" move={debug.forward} onMove={move}>
          <PlayNextIcon />
        </Control>
        <Control label="Go to end" move={debug.end} onMove={move}>
          <FastForwardIcon />
        </Control>
        <Control label="Rerun" move={debug.rerun} onMove={move}>
          <SyncIcon />
        </Control>
        <span className="flex-1" />
        <Place at={{ file: entry.importPath }} className="text-[13px]">
          {entry.importPath.slice(entry.importPath.lastIndexOf('/') + 1)}
        </Place>
      </div>
      {/* One listener for the whole list. A row is then given nothing that changes while a run goes on, so a run of thousands of steps draws each row once. */}
      <ol
        aria-label="Steps"
        onClick={(event) => {
          const id = (event.target as Element).closest<HTMLElement>('[data-go-to]')?.dataset.goTo;
          if (id) move(debug.goTo(Number(id)));
        }}
      >
        {rows.map((row) => (
          <StepRow key={row.id} row={row} />
        ))}
      </ol>
      {rows.length === 0 && !error && !live && <p className="text-muted-foreground px-5 py-4 text-[13px]">The test of this story used none of the tools of its context, so it has no steps to show.</p>}
      {error && (
        <div className="px-[15px] py-3" data-testid="run-error">
          <p className="text-destructive mb-1 text-[13px] font-bold">The story failed outside a step of its test</p>
          <Failure error={error} />
        </div>
      )}
    </div>
  );
}

const BADGE = { pass: 'bg-positive', fail: 'bg-destructive', runs: 'bg-warning', paused: 'bg-warning' };

/**
 * A click here must not take the focus: the story is in a frame, and a play function types into
 * whatever has the focus in it. When the manager takes the focus in the middle of a
 * `userEvent.type`, the rest of the keys go nowhere and the test fails for no reason of its own.
 * So the debugger's buttons are pressed without being focused; the Tab key still reaches them.
 */
const keepFocus = (event: MouseEvent) => event.preventDefault();

/** A button of the debugger. It is disabled when there is nothing for it to do. */
function Control({ label, move, onMove, children }: { label: string; move: Move | undefined; onMove: (move: Move) => void; children: ReactElement }) {
  return (
    <Tool label={label}>
      <button type="button" disabled={!move} onMouseDown={keepFocus} onClick={() => move && onMove(move)}>
        {children}
      </button>
    </Tool>
  );
}

/** Where the play function is held: a line above the step that starts next. The list follows it. */
function Held() {
  const line = useRef<HTMLSpanElement>(null);
  // In braces: a browser may answer a scroll with a promise, and what an effect returns is its cleanup.
  useEffect(() => {
    line.current?.scrollIntoView({ block: 'center' });
  }, []);
  return (
    <span ref={line} className="border-warning pointer-events-none absolute inset-x-0 -top-px z-[1] border-t-2" data-testid="held" role="separator" aria-label="The play function is held here">
      <span className="border-l-warning absolute -top-[5.5px] left-0 border-y-[4.5px] border-l-[7px] border-y-transparent" />
    </span>
  );
}

const DOT = (label: string) => <span className="bg-muted-foreground/40 mx-auto block size-1.5 rounded-full" aria-label={label} />;
const ICON = {
  passed: <CheckIcon className="text-positive" aria-label="passed" />,
  failed: <StopAltIcon className="text-destructive" aria-label="failed" />,
  running: <PlayIcon className="text-primary" aria-label="running" />,
  held: DOT('held'),
  waiting: DOT('not run yet'),
};

/** A row says the same as before when each of its fields does. What a step was called with is the object its entry brought, which stays. */
const sameRow = ({ row: a }: { row: Record<string, unknown> }, { row: b }: { row: Record<string, unknown> }) => Object.keys({ ...a, ...b }).every((key) => a[key] === b[key]);

/**
 * A step: how it went, and what was called. A step the debugger can hold before is a button that
 * goes there (the list listens). One that cannot wait is not: a run goes on through it to the
 * next that can. The step the story page is held before has the line above it.
 */
const StepRow = memo(function StepRow({ row }: { row: Row }) {
  const error = row.status === 'failed' ? row.error : undefined;
  const started = row.status !== 'waiting' && row.status !== 'held';
  const call = (
    <>
      <span className="flex h-5 items-center">{ICON[row.status]}</span>
      <span className={cn('min-w-0 font-mono text-[12px] leading-5 break-words transition-opacity', !started && 'opacity-50')} data-testid="call">
        <Call step={row} />
      </span>
    </>
  );
  const line = 'grid min-h-10 w-full grid-cols-[14px_minmax(0,1fr)] items-start gap-2.5 py-2.5 pr-[15px] text-left';
  const indent = { paddingLeft: 15 + row.depth * 20 };
  return (
    <li className={cn('border-border relative border-b', row.status === 'failed' && 'bg-destructive/5')} data-testid="step" data-status={row.status} data-step={row.id}>
      {row.status === 'held' && <Held />}
      {row.waits ? (
        <button type="button" className={cn(line, 'hover:bg-hover/50 cursor-pointer outline-none focus-visible:shadow-[inset_3px_0_0_0_var(--ring)]')} style={indent} onMouseDown={keepFocus} data-go-to={row.id} title="Hold the story before this step">
          {call}
        </button>
      ) : (
        <div className={line} style={indent}>
          {call}
        </div>
      )}
      {error && (
        <div className="pr-[15px] pb-3" style={{ paddingLeft: 39 + row.depth * 20 }}>
          <Failure error={error} />
        </div>
      )}
    </li>
  );
}, sameRow);

/** Why a step failed, in the library's own words, and where in the author's file. */
function Failure({ error }: { error: ErrorInfo }) {
  return (
    <>
      <pre className="font-mono text-[12px] leading-5 whitespace-pre-wrap" data-testid="step-error">
        {error.message.split('\n').map((text, i) => (
          // A comparison of two values comes as a diff: what was expected, and what was there instead.
          <span key={i} className={cn(/^- /.test(text) && 'text-positive-foreground', /^\+ /.test(text) && 'text-destructive')}>
            {i > 0 && '\n'}
            {text}
          </span>
        ))}
      </pre>
      {error.at && (
        <Place at={error.at} className="mt-2 font-mono text-[12px]">
          {`${error.at.file.replace(/^\//, '')}:${error.at.line}:${error.at.column}`}
        </Place>
      )}
    </>
  );
}

/** A place in the author's code. With a server it opens in their editor; a static build can only name it. */
function Place({ at, className, children }: { at: Pick<SourceLocation, 'file'> & Partial<SourceLocation>; className?: string; children: string }) {
  const open = useOpenInEditor();
  if (!open) {
    return (
      <span className={cn('text-muted-foreground block', className)} data-testid="place">
        {children}
      </span>
    );
  }
  return (
    <button type="button" className={cn('text-primary block cursor-pointer text-left hover:underline', className)} onClick={() => open(at)} title="Open in editor" data-testid="place">
      {children}
    </button>
  );
}
