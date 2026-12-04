// Runs on the server. The props come from React component meta (TypeScript), and the story's own
// args from its file. No docgen code, and no story code, has to run in the preview for this panel.
import { data, type LoaderArgs, type Opaque, type Prop } from 'sb/manager';

export type Control = 'boolean' | 'text' | 'number' | 'color' | 'radio' | 'select' | 'object' | 'none';
export type Row = Prop & { control: Control; value: unknown };

const isOpaque = (value: unknown): value is Opaque => typeof value === 'object' && value !== null && ('$action' in value || '$code' in value);

function controlOf(prop: Prop, declared: unknown, value: unknown): Control {
  if (isOpaque(value)) return 'none';
  if (typeof declared === 'string') return declared === 'color' || declared === 'boolean' || declared === 'number' || declared === 'select' || declared === 'radio' || declared === 'object' ? declared : 'text';
  if (prop.kind === 'boolean') return 'boolean';
  if (prop.kind === 'number') return 'number';
  if (prop.kind === 'string') return 'text';
  if (prop.kind === 'enum' && prop.options) return prop.options.length <= 5 ? 'radio' : 'select';
  if (prop.kind === 'function') return 'none';
  return 'object';
}

export async function loader({ params, context }: LoaderArgs) {
  const story = (await context.index()).entries.get(params.storyId!);
  if (story?.type !== 'story') throw data(`There is no story "${params.storyId}".`, { status: 404 });
  const props = story.component ? await context.props(story.component) : [];
  // An arg without a prop still gets a row, as in Storybook.
  const extra = Object.keys(story.args).filter((name) => !props.some((prop) => prop.name === name));
  const all: Prop[] = [...props, ...extra.map((name) => ({ name, description: '', required: false, type: typeof story.args[name], kind: typeof story.args[name] }))];
  const rows: Row[] = all.map((prop) => {
    const value = story.args[prop.name];
    const declared = (story.argTypes[prop.name] as { control?: unknown } | undefined)?.control;
    return { ...prop, control: controlOf(prop, typeof declared === 'object' && declared ? (declared as { type?: unknown }).type : declared, value), value: isOpaque(value) ? undefined : value };
  });
  return { rows };
}

export type ControlsData = Awaited<ReturnType<typeof loader>>;
