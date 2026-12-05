// The controls of one story, wired: the rows the server worked out, and the args and globals of the
// session. The Controls panel shows them for the story that is open, and a docs page for the story
// its block names.
import { reports } from 'turbobook/contracts';
import {
  sameArg,
  useArgs,
  useEdit,
  useGlobals,
  useReport,
  type Prop,
  type StoryCode,
} from 'turbobook/manager';

import { controlsOf } from './rows.ts';
import { ControlsTable } from './table.tsx';

/** What the server says of a story's controls. The props go along: the story page of the tab reports the story too, and what it says is newer. */
export type StoryControlsData = ReturnType<typeof controlsOf> & { props: Prop[] };

/**
 * `code`: the story's code stands above these controls (the Controls panel). The table then has a
 * button that copies it as it is now, and its Reset puts the code back too: the story as its file
 * has it.
 */
export function StoryControls({
  storyId,
  data,
  code,
}: {
  storyId: string;
  data: StoryControlsData;
  code?: StoryCode;
}) {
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
      onReset={() => (resetArgs(), code && setEdit(undefined))}
      code={code && (edit?.text ?? code.text)}
      edited={code && edit !== undefined}
    />
  );
}
