// The controls of one story, wired: the rows the server worked out, and the args and globals of the
// session. The Controls panel shows them for the story that is open, and a docs page for the story
// its block names.
import { reports } from 'turbobook/contracts';
import {
  api,
  isOpaque,
  read,
  sameArg,
  useArgs,
  useEdit,
  useElement,
  useGlobals,
  useQuery,
  useReport,
  valuesOf,
  type Prop,
  type SelectedElement,
  type StoryCode,
} from 'turbobook/manager';

import { controlsOf, ownArgs, toRows, type Row } from './rows.ts';
import { ControlsTable } from './table.tsx';

/**
 * What the server says of a story's controls. The props go along: the story page of the tab
 * reports the story too, and what it says is newer. The code goes along: JSX has its props
 * written in it, and its controls are of its elements.
 */
export type StoryControlsData = ReturnType<typeof controlsOf> & {
  props: Prop[];
  /** The name the story's file has its component under. */
  component?: string;
  code?: StoryCode;
};

/**
 * The controls of a story. Of one that is drawn by JSX they are of an element of that code: the
 * one the caret is in, and before that the story's component. Of one that is drawn by a function
 * they are of the story's args. Reset puts the story back as its file has it, args and code.
 */
export function StoryControls({ storyId, data }: { storyId: string; data: StoryControlsData }) {
  // The story page of this tab has run the story too, and what it reports is the newest: an edit
  // that nobody asked a run of yet, or everything, before any run.
  const reported = useReport(reports.prepared, storyId);
  const { rows, args: own } = reported ? controlsOf(data.props, reported) : data;
  const [args, setArgs, resetArgs] = useArgs(storyId);
  const [edit, setEdit] = useEdit(storyId);
  const element = useElement(storyId, data.code);
  // As the story sees them: a row with `if: { global }` is there when the story gets the arg.
  const globals = useGlobals();
  // The session holds only what differs from the story's own args: a value that is typed back is no longer held.
  const change = (name: string, value: unknown) =>
    sameArg(value, own[name]) ? resetArgs([name]) : setArgs({ [name]: value });
  const reset = () => (resetArgs(), setEdit(undefined));
  if (element)
    return (
      <ElementControls
        storyId={storyId}
        element={element}
        // The props of the story's component are here with the page, and so is what the story says of them.
        known={data.component === undefined ? {} : { [data.component]: data.props }}
        declared={element.name === data.component ? rows : []}
        edited={edit !== undefined}
        onReset={reset}
      />
    );
  return (
    <ControlsTable
      rows={rows}
      own={own}
      args={args}
      globals={globals}
      onChange={change}
      onReset={reset}
      edited={edit !== undefined}
      // The story is drawn by JSX that was typed, which has its props written in it: its args change nothing.
      off={edit?.compiled !== undefined && !edit.args}
    />
  );
}

/**
 * The controls of one element of the story's code: the one the caret is in. Its rows are the props
 * of its component, as the server knows them of everything the story's file can name, and what its
 * tag writes. A control shows what the tag says and writes what it is set to in the code, so there
 * are no args here: the code is the value. What the code says another way than as a value (a
 * call, a function, JSX) has no control.
 */
function ElementControls({
  storyId,
  element,
  known,
  declared,
  edited,
  onReset,
}: {
  storyId: string;
  element: SelectedElement;
  /** The props of the components that are known without asking, by the name the story's file has them under. */
  known: Record<string, Prop[]>;
  /** The story's own rows, when the element is the story's component: what its argTypes say holds for it. */
  declared: Row[];
  edited: boolean;
  onReset: () => void;
}) {
  // Of any other component: what the editor offers while typing, asked for once per story.
  const { data: tags = known } = useQuery({
    ...read(api().tags[':storyId'], { param: { storyId } }),
    staleTime: Infinity,
    enabled: !(element.name in known),
  });
  const globals = useGlobals();
  // A prop whose type lists a few strings can be picked from them, as the editor offers them.
  const props = (known[element.name] ?? tags[element.name] ?? []).map((prop) => ({
    ...prop,
    options: prop.options ?? valuesOf(prop),
  }));
  // A string, a number or a yes that the code writes out is edited as one, whatever else the prop's type allows.
  const written = Object.entries(element.props).flatMap(([name, value]) =>
    ['string', 'number', 'boolean'].includes(typeof value)
      ? [[name, { type: typeof value }] as const]
      : [],
  );
  const story = {
    args: element.props,
    // And text between the tags is typed as text, whatever the component says its children can be.
    argTypes: { ...Object.fromEntries(written), children: { control: 'text' } },
    parameters: {},
  };
  // What the tag writes comes first, in the order it writes it: that is what the element is, and the rest is what it could be.
  const { first } = element;
  const place = (name: string) => (first.includes(name) ? first.indexOf(name) : first.length);
  const ofCode = toRows(props, story);
  const byName = new Map(ofCode.map((row) => [row.name, row]));
  const rows = [
    // A row the story says something of is the story's, with the value the code writes. A value
    // the code writes out plainly is edited as that, where the story's row would edit it as JSON.
    ...declared.map((row) => {
      const own = byName.get(row.name);
      const plain = row.control?.type === 'object' && typeof own?.value !== 'object';
      return { ...row, value: own?.value, control: plain ? own?.control : row.control };
    }),
    ...ofCode.filter((row) => !declared.some((other) => other.name === row.name)),
  ]
    .map((row) => (isOpaque(element.props[row.name]) ? { ...row, control: undefined } : row))
    .toSorted((a, b) => place(a.name) - place(b.name));
  return (
    <>
      <div
        className="border-border bg-muted/40 text-muted-foreground flex items-center gap-1.5 border-b px-5 py-2 text-[13px]"
        data-testid="controls-of"
      >
        Props of
        <code className="text-foreground font-mono text-[12px]">&lt;{element.name}&gt;</code>
      </div>
      <ControlsTable
        rows={rows}
        own={ownArgs(story)}
        args={{}}
        globals={globals}
        onChange={(name, value) => void element.set(name, value)}
        onReset={onReset}
        edited={edited}
      />
    </>
  );
}
