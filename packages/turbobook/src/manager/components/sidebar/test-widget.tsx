import {
  ChevronSmallUpIcon,
  EyeIcon,
  PlayAllHollowIcon,
  PlayHollowIcon,
  StopAltIcon,
} from '@storybook/icons';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useId, useState, type CSSProperties } from 'react';

import type { Status } from '../../../shared/contracts.ts';
import { LOUD, readFilter } from '../../../shared/tree.ts';
import { useManager, usePage } from '../../context.tsx';
import { found } from '../../read.ts';
import { useLinkSearch, type Search } from '../../session.ts';
import { useTests } from '../../tests.ts';
import { Tool } from '../tool.tsx';

type Props = {
  /** How many stories have an error, and how many a warning, as their status. */
  counts: Partial<Record<Status, number>>;
};

const duration = (ms: number) =>
  ms < 1000
    ? `${ms} ms`
    : ms < 60_000
      ? `${(ms / 1000).toFixed(1)} s`
      : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
const tests = (count: number) => `${count} ${count === 1 ? 'test' : 'tests'}`;

/** How a kind of check went over all stories, in words. */
const WENT: Record<Status, string> = {
  error: 'failed',
  warning: 'has warnings',
  success: 'passed',
  pending: 'is running',
};

/**
 * The test widget, at the foot of the sidebar, as Storybook has it: run the tests of every story,
 * see the run get further, stop it, switch watch mode, and see what was found, per kind of check
 * and as two counts that narrow the sidebar to the stories that need someone.
 *
 * A test of a story is a run of its story page: it renders, its play function runs, and then the
 * checks of the addons. So there is nothing to choose here, and a line per panel that shows a fact
 * of that run (`Addon.panels[].fact`).
 *
 * It only asks and shows. What the server tells of the run is `tests`, what the runs found is
 * `found`, and both are in the page from the start. In a static build nobody can ask: the widget
 * shows the run the build asked for, and has no buttons.
 */
export function TestWidget({ counts }: Props) {
  const live = Boolean(usePage().live);
  const { panels } = useManager();
  const { total, done, running, ms, watching, error, pending, run, stop, watch } = useTests();
  const { data: known } = useSuspenseQuery(found);
  const chosen = readFilter(useSearch({ strict: false })).statuses;
  const navigate = useNavigate();
  const linkSearch = useLinkSearch();
  const [open, setOpen] = useState(false);
  const content = useId();
  const title = useId();

  const narrow = (status: Status) =>
    navigate({
      to: '.',
      search: (before: Search) => ({
        ...before,
        status:
          LOUD.filter((loud) => chosen.includes(loud) !== (loud === status)).join(',') || undefined,
      }),
      replace: true,
      resetScroll: false,
    });

  const said =
    error ??
    (running
      ? done === 0
        ? 'Starting...'
        : `Testing... ${done}/${total}`
      : ms !== undefined
        ? `Ran ${tests(total)} in ${duration(ms)}`
        : watching
          ? 'Watching for file changes'
          : // The server keeps what runs found, also from before it started again.
            Object.keys(known).length > 0
            ? 'From an earlier run'
            : 'Not run');
  // A ring that fills as the run gets further. With nothing done yet it turns.
  const RING = 2 * Math.PI * 11;

  return (
    <div className="turbobook-tests-foot">
      <section
        className="turbobook-tests"
        aria-labelledby={title}
        data-running={running || undefined}
        data-failing={(running && Boolean(counts.error)) || error !== undefined || undefined}
        data-open={open || undefined}
        data-testid="tests"
      >
        <div className="turbobook-tests-card">
          {/* The bar is first for the keyboard and a screen reader, and under the rest on screen. */}
          <div className="turbobook-tests-bar" onClick={() => setOpen(!open)}>
            {live ? (
              <button
                type="button"
                className="turbobook-tests-button mr-auto"
                disabled={running}
                onClick={(event) => {
                  event.stopPropagation();
                  run();
                }}
              >
                <PlayAllHollowIcon />
                {running ? 'Running...' : 'Run tests'}
              </button>
            ) : (
              <span className="mr-auto truncate px-2">Tests of this build</span>
            )}
            <Tool
              label={open ? 'Collapse testing module' : 'Expand testing module'}
              className="turbobook-tests-toggle"
            >
              <button
                type="button"
                aria-expanded={open}
                aria-controls={content}
                onClick={(event) => {
                  event.stopPropagation();
                  setOpen(!open);
                }}
              >
                <ChevronSmallUpIcon />
              </button>
            </Tool>
            {LOUD.map(
              (status) =>
                Boolean(counts[status]) && (
                  <Tool
                    key={status}
                    label={
                      chosen.includes(status)
                        ? `Show every story again`
                        : `Show only the ${counts[status]} ${counts[status] === 1 ? 'story' : 'stories'} with ${status}s`
                    }
                    active={chosen.includes(status)}
                    className="turbobook-tests-count"
                  >
                    <button
                      type="button"
                      data-status={status}
                      data-testid={`tests-${status}s`}
                      onClick={(event) => {
                        event.stopPropagation();
                        void narrow(status);
                      }}
                    >
                      {counts[status]! < 1000 ? counts[status] : '999+'}
                    </button>
                  </Tool>
                ),
            )}
          </div>

          <div id={content} className="turbobook-tests-content">
            <div className="flex justify-between gap-3 px-3 py-2">
              <div className="flex min-w-0 flex-col">
                <h2
                  id={title}
                  className="text-[12px] font-normal data-failed:font-bold data-failed:text-destructive"
                  data-failed={error !== undefined || undefined}
                >
                  {error !== undefined
                    ? 'Component tests didn’t complete'
                    : live
                      ? 'Run component tests'
                      : 'Component tests of this build'}
                </h2>
                <p
                  className="text-muted-foreground truncate"
                  data-testid="tests-said"
                  title={error}
                >
                  {said}
                </p>
              </div>
              {live && (
                <div className="flex gap-1">
                  <Tool label="Watch mode" active={watching}>
                    <button type="button" onClick={() => watch(!watching)}>
                      <EyeIcon />
                    </button>
                  </Tool>
                  {running ? (
                    <Tool label="Stop test run" className="relative">
                      <button type="button" disabled={pending} onClick={stop}>
                        <svg
                          className="turbobook-tests-ring"
                          viewBox="0 0 24 24"
                          data-turning={done === 0 || undefined}
                          style={
                            {
                              '--done': total > 0 ? done / total : 0,
                              '--ring': RING,
                            } as CSSProperties
                          }
                          aria-hidden="true"
                        >
                          <circle cx="12" cy="12" r="11" />
                          <circle cx="12" cy="12" r="11" />
                        </svg>
                        <StopAltIcon className="size-2.5!" />
                      </button>
                    </Tool>
                  ) : (
                    <Tool label="Start test run">
                      <button type="button" onClick={() => run()}>
                        <PlayHollowIcon />
                      </button>
                    </Tool>
                  )}
                </div>
              )}
            </div>
            <ul className="px-1 pb-1">
              {panels.map(({ name, title, fact }) => {
                if (!fact) return null;
                const { status, count, storyId } = known[fact] ?? {};
                const label = `${title}: ${status ? `${WENT[status]}${count ? `, ${count} ${count === 1 ? 'story' : 'stories'} with an error or a warning` : ''}` : running ? 'testing in progress' : live ? 'run tests to see results' : 'nothing was found'}`;
                const dot = (
                  <>
                    {count || null}
                    <span className="turbobook-tests-dot" data-status={status} />
                  </>
                );
                return (
                  <li key={name} className="flex h-8 items-center justify-between pl-2">
                    {title}
                    {storyId ? (
                      <Tool
                        label={label}
                        className="text-foreground w-auto min-w-7 gap-1 px-1.5 text-[12px] font-bold"
                      >
                        <Link
                          to="/story/$storyId"
                          params={{ storyId }}
                          search={{ ...linkSearch(storyId), panel: name }}
                          className="turbobook-tests-found"
                          data-testid={`tests-found-${name}`}
                        >
                          {dot}
                        </Link>
                      </Tool>
                    ) : (
                      <span className="turbobook-tests-found" role="img" aria-label={label}>
                        {dot}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>
      {/* What a screen reader hears of a run: that it began, and how it ended. Not every story in between. */}
      <p className="sr-only" role="status">
        {running ? 'Test run started.' : ms !== undefined ? `Test run finished. ${said}.` : ''}
      </p>
    </div>
  );
}
