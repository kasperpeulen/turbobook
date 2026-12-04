import { useMemo } from 'react';
import { reports } from 'sb/contracts';
import { sameArg, useArgs, useGlobals, useLoaderData, useParams, useReport } from 'sb/manager';

import type { ControlsData } from './panel.loader.ts';
import { controlsOf } from './rows.ts';
import { ControlsTable } from './table.tsx';

/** The Controls panel: the rows the server worked out, and the args and globals of the session. The table knows neither. */
export default function ControlsPanel() {
  const data = useLoaderData() as ControlsData;
  const { storyId } = useParams();
  // The story page of this tab has run the story too, and what it reports is the newest: an edit
  // that the server's browser has not run yet, or everything, on a machine where it has no browser.
  const reported = useReport(reports.prepared, storyId);
  const { rows, args: own } = useMemo(() => (reported ? controlsOf(data.props, reported) : data), [reported, data]);
  const [args, setArgs, resetArgs] = useArgs(storyId!);
  // As the story sees them: a row with `if: { global }` is there when the story gets the arg.
  const globals = useGlobals();
  // The session holds only what differs from the story's own args: a value that is typed back is no longer held.
  const change = (name: string, value: unknown) => (sameArg(value, own[name]) ? resetArgs([name]) : setArgs({ [name]: value }));
  // Another story starts with every section open again.
  return <ControlsTable key={storyId} rows={rows} own={own} args={args} globals={globals} onChange={change} onReset={() => resetArgs()} />;
}
