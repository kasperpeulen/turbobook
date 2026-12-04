import { sameArg, useArgs, useLoaderData, useParams, useSession } from 'sb/manager';

import type { ControlsData } from './panel.loader.ts';
import { ControlsTable } from './table.tsx';

/** The Controls panel: the rows the server worked out, and the args and globals of the session. The table knows neither. */
export default function ControlsPanel() {
  const { rows, args: own } = useLoaderData() as ControlsData;
  const { storyId } = useParams();
  const [args, setArgs, resetArgs] = useArgs(storyId!);
  const { globals } = useSession();
  // The session holds only what differs from the story's own args: a value that is typed back is no longer held.
  const change = (name: string, value: unknown) => (sameArg(value, own[name]) ? resetArgs([name]) : setArgs({ [name]: value }));
  // Another story starts with every section open again.
  return <ControlsTable key={storyId} rows={rows} own={own} args={args} globals={globals} onChange={change} onReset={() => resetArgs()} />;
}
