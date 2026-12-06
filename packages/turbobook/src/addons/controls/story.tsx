// The controls of one story, wired: the rows the server worked out, and the args and globals of the
// session. The Controls panel shows them for the story that is open, and a docs page for the story
// its block names.
import { reports } from 'turbobook/contracts';
import { sameArg, useArgs, useEdit, useGlobals, useReport, type Prop } from 'turbobook/manager';

import { controlsOf } from './rows.ts';
import { ControlsTable } from './table.tsx';

/** What the server says of a story's controls. The props go along: the story page of the tab reports the story too, and what it says is newer. */
export type StoryControlsData = ReturnType<typeof controlsOf> & { props: Prop[] };

/** Reset puts the story back as its file has it: its args, and its code where someone edited that. */
export function StoryControls({ storyId, data }: { storyId: string; data: StoryControlsData }) {
  // The story page of this tab has run the story too, and what it reports is the newest: an edit
  // that nobody asked a run of yet, or everything, before any run.
  const reported = useReport(reports.prepared, storyId);
  const { rows, args: own } = reported ? controlsOf(data.props, reported) : data;
  const [args, setArgs, resetArgs] = useArgs(storyId);
  const [edit, setEdit] = useEdit(storyId);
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
      onReset={() => (resetArgs(), setEdit(undefined))}
      edited={edit !== undefined}
      // The story is drawn by JSX that was typed, which has its props written in it: its args change nothing.
      off={edit?.compiled !== undefined && !edit.args}
    />
  );
}
