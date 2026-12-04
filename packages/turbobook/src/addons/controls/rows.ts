// The rows of the Controls table: what the component's props (React component meta), the story's
// argTypes and its args say together. It is a function of data to data, so it runs wherever those
// three are known, and whatever shows the rows (a panel, a docs page) gets the same ones.
import {
  decodeValue,
  isOpaque,
  type Condition,
  type Opaque,
  type Prepared,
  type Prop,
} from 'turbobook/contracts';

const CONTROLS = [
  'boolean',
  'text',
  'number',
  'range',
  'color',
  'date',
  'object',
  'file',
  'radio',
  'inline-radio',
  'check',
  'inline-check',
  'select',
  'multi-select',
] as const;
/** The control a value gets when the story declares none, by its kind (`string`) or, for a class, its type (`Date`). */
const INFERRED = new Map<string, Control['type']>([
  ['boolean', 'boolean'],
  ['number', 'number'],
  ['string', 'text'],
  ['Date', 'date'],
]);
const WITH_OPTIONS = ['radio', 'inline-radio', 'check', 'inline-check', 'select', 'multi-select'];

export type Option = { label: string; value: unknown };
export type Control = {
  type: (typeof CONTROLS)[number];
  /** `number` and `range`. */
  min?: number;
  max?: number;
  step?: number;
  /** `text`. */
  maxLength?: number;
  /** `file`: what the file picker offers, e.g. `image/*`. */
  accept?: string;
  /** `color`: swatches to pick from. */
  presetColors?: string[];
  /** The controls that choose from a list. */
  options?: Option[];
};

export type Row = {
  name: string;
  description: string;
  required: boolean;
  type: string;
  defaultValue?: string;
  category?: string;
  subcategory?: string;
  /** The row is only there while another arg passes this test. */
  if?: Condition;
  /** The control shows the value and cannot change it. */
  readonly: boolean;
  /** Absent when the arg cannot be edited: a function, or a control the story switched off. */
  control?: Control;
  /** The story's own value, when it is known. */
  value?: unknown;
};

/** An entry of `argTypes`, as a story file writes it. */
type ArgType = {
  description?: string;
  type?: string | { name?: string; required?: boolean; value?: unknown };
  control?:
    | false
    | null
    | string
    | (Partial<Omit<Control, 'options'>> & { disable?: boolean; labels?: Record<string, string> });
  options?: unknown[];
  table?: {
    disable?: boolean;
    readonly?: boolean;
    category?: string;
    subcategory?: string;
    type?: { summary?: string };
    defaultValue?: { summary?: string };
  };
  if?: Condition;
};
type ControlsParameters = {
  sort?: 'alpha' | 'requiredFirst' | 'none';
  include?: Filter;
  exclude?: Filter;
  presetColors?: string[];
};
type Filter = string | string[] | RegExp;

/** What a story's run reported of the story itself, as values again. */
export type Own = {
  args: Record<string, unknown>;
  argTypes: Record<string, unknown>;
  parameters: Record<string, unknown>;
};

/** A value that never left the story page (a function, an element) is as good as not written. */
const known = <T>(value: T | Opaque | undefined): T | undefined =>
  isOpaque(value) ? undefined : value;
const matches = (filter: Filter, name: string) =>
  filter instanceof RegExp ? filter.test(name) : [filter].flat().includes(name);

function controlOf(
  kind: string,
  type: string,
  argType: ArgType,
  options: unknown[] | undefined,
  presetColors?: string[],
): Control | undefined {
  const declared = known(argType.control);
  if (declared === false || declared === null || (typeof declared === 'object' && declared.disable))
    return undefined;
  const { labels, disable, ...config } =
    typeof declared === 'object' ? declared : { type: declared };
  // Without a declared control, the kind of value decides. A function gets none.
  const inferred =
    kind === 'function'
      ? undefined
      : options
        ? options.length <= 5
          ? 'radio'
          : 'select'
        : (INFERRED.get(kind) ?? INFERRED.get(type) ?? 'object');
  const control = { ...config, type: config.type ?? inferred } as Control;
  if (!CONTROLS.includes(control.type)) return undefined;
  if (control.type === 'color') control.presetColors ??= presetColors;
  if (!WITH_OPTIONS.includes(control.type)) return control;
  // A list to choose from needs the list, all of it: one that is empty, or has an option the server could not read, gives no control.
  if (!options || options.length === 0 || options.some(isOpaque)) return undefined;
  const label = (value: unknown) => {
    // `labels` is keyed by an option as JavaScript writes it as text, as in Storybook (`'a,b'`).
    // `Object.hasOwn`: an option called `constructor` has no label unless the story gave it one.
    const key = String(value as string);
    const given = labels && Object.hasOwn(labels, key) ? labels[key] : undefined;
    if (typeof given === 'string') return given;
    return typeof value === 'object' ? JSON.stringify(value) : key;
  };
  return { ...control, options: options.map((value) => ({ value, label: label(value) })) };
}

/** Items that share a key sit together. Those without one come first; the rest keep the order in which their key first appears. */
function grouped<T>(
  items: T[],
  key: (item: T) => string | undefined,
  within: (group: T[]) => T[] = (group) => group,
): T[] {
  const groups = Map.groupBy(items, (item) => key(item) ?? '');
  return [
    ...within(groups.get('') ?? []),
    ...[...groups].filter(([name]) => name !== '').flatMap(([, group]) => within(group)),
  ];
}

/** The story's own args, as far as the server could read them as data. */
export const ownArgs = (story: Pick<Own, 'args'>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(story.args).filter(([, value]) => !isOpaque(value)));

export function toRows(props: Prop[], story: Own): Row[] {
  const { sort, include, exclude, presetColors } = (known(story.parameters.controls) ??
    {}) as ControlsParameters;
  const byName = new Map(props.map((prop) => [prop.name, prop]));
  // A prop, an argType and an arg each make a row, as in Storybook.
  const names = [
    ...new Set([...byName.keys(), ...Object.keys(story.argTypes), ...Object.keys(story.args)]),
  ];

  const rows = names.flatMap((name): Row[] => {
    const prop = byName.get(name);
    const argType = (known(story.argTypes[name]) ?? {}) as ArgType;
    const table = known(argType.table) ?? {};
    if (
      table.disable ||
      (include && !matches(include, name)) ||
      (exclude && matches(exclude, name))
    )
      return [];

    const arg = story.args[name];
    const isAction = isOpaque(arg) && '$fn' in arg;
    const declaredType = known(argType.type);
    const typeName = typeof declaredType === 'object' ? declaredType.name : declaredType;
    const kind = isAction
      ? 'function'
      : (typeName ?? prop?.kind ?? (known(arg) === undefined ? 'other' : typeof arg));
    // Storybook's `type: { name: 'enum', value: [...] }` is a list of options too.
    const options =
      known(argType.options) ??
      (typeof declaredType === 'object' && declaredType.name === 'enum'
        ? declaredType.value
        : undefined) ??
      prop?.options;
    const type = table.type?.summary ?? prop?.type ?? typeName ?? kind;
    return [
      {
        name,
        description: known(argType.description) ?? prop?.description ?? '',
        required:
          (typeof declaredType === 'object' ? declaredType.required : undefined) ??
          prop?.required ??
          false,
        type,
        defaultValue: table.defaultValue?.summary ?? prop?.defaultValue,
        category: table.category,
        subcategory: table.subcategory,
        if: known(argType.if),
        readonly: table.readonly ?? false,
        control: controlOf(
          kind,
          type,
          argType,
          Array.isArray(options) ? options : undefined,
          presetColors,
        ),
        value: known(arg),
      },
    ];
  });

  if (sort === 'alpha' || sort === 'requiredFirst')
    rows.sort(
      (a, b) =>
        (sort === 'requiredFirst' ? Number(b.required) - Number(a.required) : 0) ||
        a.name.localeCompare(b.name),
    );
  return grouped(
    rows,
    (row) => row.category,
    (category) => grouped(category, (row) => row.subcategory),
  );
}

/**
 * The rows and the story's own args, from the component's props and what a run of the story
 * reported. Until a story has run, there is what the component's types say and nothing of its own.
 */
export function controlsOf(
  props: Prop[],
  prepared?: Pick<Prepared, 'args' | 'argTypes' | 'parameters'>,
) {
  const { args = {}, argTypes = {}, parameters = {} } = prepared ?? {};
  const own = decodeValue({ args, argTypes, parameters }) as Own;
  return { rows: toRows(props, own), args: ownArgs(own) };
}
