import {
  CheckIcon,
  FastForwardIcon,
  PlayBackIcon,
  PlayIcon,
  PlayNextIcon,
  RewindIcon,
  StopAltIcon,
  SyncIcon,
} from '@storybook/icons';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  foldSteps,
  PAUSE_AFTER,
  reports,
  type ErrorInfo,
  type SourceLocation,
  type Step,
} from 'turbobook/contracts';
import {
  api,
  cn,
  read,
  rerun,
  Tool,
  useOpenInEditor,
  useParams,
  useReport,
  useStoryGlobal,
  useStream,
  useSuspenseQuery,
  type LoaderArgs,
} from 'turbobook/manager';

import type server from './api.ts';
import { debuggerOf, rowsOf, type Move, type Row, type Run } from './steps.ts';
import { Call } from './value.tsx';

/** The test of a story as the server's last run left it. The loader and the panel ask for it with these words. */
const interactions = (storyId: string) =>
  read(api<typeof server>().interactions[':storyId'], { param: { storyId } });
/** The story itself: the core's answer, which the story's page has asked for already. */
const story = (storyId: string) => read(api().story[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) =>
  Promise.all([
    context.queryClient.fetchQuery(interactions(params.storyId)),
    context.queryClient.fetchQuery(story(params.storyId)),
  ]);

/** How a run ended: its steps, whether it failed, and what it failed with. */
type Result = { steps: Step[]; failed: boolean; error?: ErrorInfo };

/**
 * The Interactions panel. Three things say what it shows:
 *   the server      the steps of the last run it kept, so a page arrives with the list
 *   the story page  of this tab: its run as it happens, step by step (the stream `core/steps`)
 *   the session     where the step debugger was told to hold (the story's global `pauseAfter`)
 * What the list is and what each button does is worked out in `steps.ts`.
 */
export default function InteractionsPanel() {
  const { storyId } = useParams();
  const { data } = useSuspenseQuery(interactions(storyId));
  const { data: entry } = useSuspenseQuery(story(storyId));
  // The run of this tab. Its first word is `core/render`, and its test is over when it says `core/test`,
  // or when the run failed or ended without one.
  const render = useReport(reports.render, storyId);
  const entries = useStream(reports.steps, storyId);
  const reported = useReport(reports.test, storyId);
  const tested = (useReport(reports.prepared, storyId) ?? entry.prepared)?.tested;
  const started = useMemo(() => foldSteps(entries), [entries]);
  const run: Run | undefined = render && {
    steps: reported?.steps ?? started,
    over: reported !== undefined || render.phase === 'failed' || render.phase === 'played',
  };
  const live = run !== undefined && !run.over;

  // The last run that finished: this tab's own, and before it has one, the server's. A run that
  // starts takes the facts of the one before away, so the panel keeps how that one ended.
  const ended: Result | undefined =
    render && run?.over
      ? {
          steps: run.steps,
          failed: reported?.status === 'error' || render.phase === 'failed',
          error: (render.phase === 'failed' && render.error) || undefined,
        }
      : undefined;
  const [kept, keep] = useState<{
    storyId: string;
    render: unknown;
    reported: unknown;
    result: Result;
  }>();
  if (ended && (kept?.render !== render || kept?.reported !== reported))
    keep({ storyId, render, reported, result: ended });
  const served: Result | undefined =
    data.test || data.error
      ? {
          steps: data.test?.steps ?? [],
          failed: data.test?.status === 'error' || data.error !== null,
          error: data.error ?? undefined,
        }
      : undefined;
  const last = ended ?? (kept?.storyId === storyId ? kept.result : undefined) ?? served;

  // A run is watched when someone holds it, or asked for it here. The run a page starts with is
  // not: it confirms what the page arrived with, so the page stays as it is unless that run differs.
  const [pauseAfter, setPauseAfter] = useStoryGlobal<number>(storyId, PAUSE_AFTER);
  const [asked, ask] = useState<string>();
  const watched = typeof pauseAfter === 'number' || asked === storyId;
  const rows = rowsOf(run, last?.steps ?? [], watched);
  const debug = debuggerOf({ run, rows, pauseAfter });
  const move = ({ pauseAfter, rerun: again }: Move) => {
    ask(storyId);
    setPauseAfter(pauseAfter);
    if (again) rerun();
  };

  // A watched run says where it is. At any other time the panel says how the last finished run went.
  const status =
    live && (watched || !last) ? (debug.held ? 'paused' : 'runs') : last?.failed ? 'fail' : 'pass';
  // What that run failed with, when no step says it: a play function that threw outside every step, or a story that never got to its test.
  const error = live && watched ? undefined : last?.error;
  const unsaid = error && !rows.some((row) => row.status === 'failed' && row.error);

  if (tested === false && rows.length === 0) {
    return (
      <div
        className="text-muted-foreground px-5 py-8 text-center text-[13px]"
        data-testid="interactions"
      >
        <p className="text-foreground font-bold">This story has no test</p>
        <p className="mt-1">
          Give it a{' '}
          <code className="border-border bg-muted rounded-sm border px-1 py-0.5 text-[12px]">
            play
          </code>{' '}
          function, and what it does is listed here, step by step.
        </p>
      </div>
    );
  }
  // Nothing is said about a story before anything is known about its test.
  if (rows.length === 0 && !last && !(live && tested)) return <div data-testid="interactions" />;

  return (
    <div data-testid="interactions" data-status={status}>
      <div
        className="border-border bg-muted sticky top-0 z-10 flex h-10 items-center gap-1.5 border-b px-[15px]"
        role="toolbar"
        aria-label="Test playback controls"
      >
        <span
          className={cn(
            'w-[76px] rounded-sm py-1 text-center text-[11px] leading-none font-bold tracking-[3px] text-white uppercase',
            BADGE[status],
          )}
          data-testid="test-status"
        >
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
      <ol aria-label="Steps">
        {rows.map((row) => (
          <Step
            key={row.id}
            row={row}
            held={debug.before === row.id}
            onGoTo={row.waits ? () => move(debug.goTo(row.id)) : undefined}
          />
        ))}
        {/* Held after the last step the list knows: what comes next has not been seen yet. */}
        {debug.before !== undefined && debug.before > rows.length && (
          <li className="relative h-0">
            <Held />
          </li>
        )}
      </ol>
      {rows.length === 0 && !unsaid && !live && (
        <p className="text-muted-foreground px-5 py-4 text-[13px]">
          The test of this story used none of the tools of its context, so it has no steps to show.
        </p>
      )}
      {unsaid && (
        <div className="px-[15px] py-3" data-testid="run-error">
          <p className="text-destructive mb-1 text-[13px] font-bold">
            The story failed outside a step of its test
          </p>
          <Failure error={error} />
        </div>
      )}
    </div>
  );
}

const BADGE = {
  pass: 'bg-positive',
  fail: 'bg-destructive',
  runs: 'bg-warning',
  paused: 'bg-warning',
};

/** A button of the debugger. It is disabled when there is nothing for it to do. */
function Control({
  label,
  move,
  onMove,
  children,
}: {
  label: string;
  move: Move | undefined;
  onMove: (move: Move) => void;
  children: ReactElement;
}) {
  return (
    <Tool label={label}>
      <button type="button" disabled={!move} onClick={() => move && onMove(move)}>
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
    <span
      ref={line}
      className="border-warning pointer-events-none absolute inset-x-0 -top-px z-[1] border-t-2"
      data-testid="held"
      role="separator"
      aria-label="The play function is held here"
    >
      <span className="border-l-warning absolute -top-[5.5px] left-0 border-y-[4.5px] border-l-[7px] border-y-transparent" />
    </span>
  );
}

const ICON = {
  passed: <CheckIcon className="text-positive" aria-label="passed" />,
  failed: <StopAltIcon className="text-destructive" aria-label="failed" />,
  running: <PlayIcon className="text-primary" aria-label="running" />,
  waiting: (
    <span
      className="bg-muted-foreground/40 mx-auto block size-1.5 rounded-full"
      role="img"
      aria-label="not run yet"
    />
  ),
};

/**
 * A step: how it went, and what was called. A step the debugger can hold before is a button that
 * goes there. One that cannot wait is not: a run goes on through it to the next that can.
 */
function Step({ row, held, onGoTo }: { row: Row; held: boolean; onGoTo?: () => void }) {
  const error = row.status === 'failed' ? row.error : undefined;
  const call = (
    <>
      <span className="flex h-5 items-center">{ICON[row.status]}</span>
      <span
        className={cn(
          'min-w-0 font-mono text-[12px] leading-5 break-words transition-opacity',
          row.status === 'waiting' && 'opacity-50',
        )}
        data-testid="call"
      >
        <Call step={row} />
      </span>
    </>
  );
  const line =
    'grid min-h-10 w-full grid-cols-[14px_minmax(0,1fr)] items-start gap-2.5 py-2.5 pr-[15px] text-left';
  const indent = { paddingLeft: 15 + row.depth * 20 };
  return (
    <li
      className={cn(
        'border-border relative border-b',
        row.status === 'failed' && 'bg-destructive/5',
      )}
      data-testid="step"
      data-status={row.status}
      data-step={row.id}
    >
      {held && <Held />}
      {onGoTo ? (
        <button
          type="button"
          className={cn(
            line,
            'hover:bg-hover/50 cursor-pointer outline-none focus-visible:shadow-[inset_3px_0_0_0_var(--ring)]',
          )}
          style={indent}
          onClick={onGoTo}
          title="Hold the story before this step"
        >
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
}

/** Why a step failed, in the library's own words, and where in the author's file. */
function Failure({ error }: { error: ErrorInfo }) {
  return (
    <>
      <pre className="font-mono text-[12px] leading-5 whitespace-pre-wrap" data-testid="step-error">
        {error.message.split('\n').map((text, i) => (
          // A comparison of two values comes as a diff: what was expected, and what was there instead.
          <span
            key={i}
            className={cn(
              /^- /.test(text) && 'text-positive-foreground',
              /^\+ /.test(text) && 'text-destructive',
            )}
          >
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
function Place({
  at,
  className,
  children,
}: {
  at: Pick<SourceLocation, 'file'> & Partial<SourceLocation>;
  className?: string;
  children: string;
}) {
  const open = useOpenInEditor();
  if (!open) {
    return (
      <span className={cn('text-muted-foreground block', className)} data-testid="place">
        {children}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={cn('text-primary block cursor-pointer text-left hover:underline', className)}
      onClick={() => open(at)}
      title="Open in editor"
      data-testid="place"
    >
      {children}
    </button>
  );
}
