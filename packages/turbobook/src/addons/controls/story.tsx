// The controls of one story, wired: the rows the server worked out, and the args and globals of the
// session. The Controls panel shows them for the story that is open, and a docs page for the story
// its block names.
import { reports } from 'turbobook/contracts';
import type { Prepared } from 'turbobook/contracts';
import { sameArg, useArgs, useFact, useGlobals, type Prop } from 'turbobook/manager';

import { controlsOf } from './rows.ts';
import { ControlsTable } from './table.tsx';

/** What the server says of a story's controls: the component's props, and the story's composition as its last run reported it. */
export type StoryControlsData = { props: Prop[]; prepared?: Prepared };

export function StoryControls({ storyId, data }: { storyId: string; data: StoryControlsData }) {
  // A frame of this tab that has run the story says the newest: an edit nobody asked a run of yet.
  const { rows, args: own } = controlsOf(
    data.props,
    useFact(reports.prepared, storyId, data.prepared),
  );
  const [args, setArgs, resetArgs] = useArgs(storyId);
  // As the story sees them: a row with `if: { global }` is there when the story gets the arg.
  const globals = useGlobals();
  // The session holds only what differs from the story's own args: a value that is typed back is no longer held.
  const change = (name: string, value: unknown) =>
    sameArg(value, own[name]) ? resetArgs([name]) : setArgs({ [name]: value });
  return (
    <ControlsTable
      rows={rows}
      own={own}
      args={args}
      globals={globals}
      onChange={change}
      onReset={() => resetArgs()}
    />
  );
}
