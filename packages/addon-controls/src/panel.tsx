import { useMemo } from 'react';
import { reports } from 'turbobook/contracts';
import { api, read, sameArg, useArgs, useGlobals, useParams, useReport, useSuspenseQuery, type LoaderArgs } from 'turbobook/manager';

import type server from './api.ts';
import { controlsOf } from './rows.ts';
import { ControlsTable } from './table.tsx';

/** The rows of a story, as the server worked them out. The loader and the panel ask for them with these words. */
const controls = (storyId: string) => read(api<typeof server>().controls[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) => context.queryClient.fetchQuery(controls(params.storyId));

/** The Controls panel: the rows the server worked out, and the args and globals of the session. The table knows neither. */
export default function ControlsPanel() {
  const { storyId } = useParams();
  const { data } = useSuspenseQuery(controls(storyId));
  // The story page of this tab has run the story too, and what it reports is the newest: an edit
  // that the server's browser has not run yet, or everything, on a machine where it has no browser.
  const reported = useReport(reports.prepared, storyId);
  const { rows, args: own } = useMemo(() => (reported ? controlsOf(data.props, reported) : data), [reported, data]);
  const [args, setArgs, resetArgs] = useArgs(storyId);
  // As the story sees them: a row with `if: { global }` is there when the story gets the arg.
  const globals = useGlobals();
  // The session holds only what differs from the story's own args: a value that is typed back is no longer held.
  const change = (name: string, value: unknown) => (sameArg(value, own[name]) ? resetArgs([name]) : setArgs({ [name]: value }));
  // Another story starts with every section open again.
  return <ControlsTable key={storyId} rows={rows} own={own} args={args} globals={globals} onChange={change} onReset={() => resetArgs()} />;
}
