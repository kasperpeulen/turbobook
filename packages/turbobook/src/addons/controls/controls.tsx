// One component per control type of Storybook. Each takes a value and reports the next one; none
// knows where args are kept. All of them render the same on the server and in the browser.
import { useEffect, useId, useRef, useState, type ComponentType, type ReactNode } from 'react';
import {
  Button,
  Checkbox,
  ChevronSmallDownIcon,
  ChevronSmallRightIcon,
  cn,
  Input,
  NativeSelect,
  NativeSelectOption,
  RadioGroup,
  RadioGroupItem,
  sameArg,
  Slider,
  Textarea,
  ToggleGroup,
  ToggleGroupItem,
} from 'turbobook/manager';

import type { Control, Option } from './rows.ts';

export type ControlProps = {
  /** What the control is called for someone who cannot see the row it is in. */
  label: string;
  control: Control;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled: boolean;
};

/** Storybook's text field: 32 px tall, 13 px type, on the content background. */
const field =
  'bg-background dark:bg-background h-8 px-2.5 py-1.5 text-[13px] leading-5 md:text-[13px]';

/**
 * Text that is being typed toward a value: half-written JSON is text, not a value yet. The text
 * follows the value, except while the value is still the one this text last produced.
 */
function useDraft(value: unknown, format: (value: unknown) => string) {
  const [draft, setDraft] = useState({ text: format(value), of: value });
  const current = sameArg(draft.of, value) ? draft : { text: format(value), of: value };
  if (current !== draft) setDraft(current);
  const { text, of: last } = current;
  return [text, (next: string, of: unknown = last) => setDraft({ text: next, of })] as const;
}

function BooleanControl({ label, value, onChange, disabled }: ControlProps) {
  return (
    <ToggleGroup
      aria-label={label}
      value={typeof value === 'boolean' ? [String(value)] : []}
      onValueChange={([next]) => next !== undefined && onChange(next === 'true')}
      disabled={disabled}
      spacing={0}
      className="bg-secondary h-7 rounded-full p-px"
    >
      {['false', 'true'].map((option) => (
        <ToggleGroupItem
          key={option}
          value={option}
          className="text-foreground/50 hover:text-foreground/50 data-pressed:bg-background data-pressed:text-foreground h-[26px] min-w-0 rounded-full! px-[15px]! text-[12px] font-bold capitalize hover:bg-transparent data-pressed:shadow-[0_0_2px_rgb(38_74_115/0.3)] not-data-pressed:first:pr-2! not-data-pressed:last:pl-2! dark:data-pressed:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]"
        >
          {option}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

function TextControl({ label, control, value, onChange, disabled }: ControlProps) {
  const text = typeof value === 'string' ? value : '';
  return (
    <div className="flex items-start gap-3">
      <Textarea
        aria-label={label}
        rows={1}
        className={cn(field, 'h-auto min-h-8')}
        placeholder="Edit string..."
        maxLength={control.maxLength}
        disabled={disabled}
        value={text}
        onChange={(event) => onChange(event.target.value)}
      />
      {control.maxLength !== undefined && (
        <span
          className={cn(
            'pt-1.5 whitespace-nowrap tabular-nums',
            text.length >= control.maxLength && 'text-destructive',
          )}
        >
          {text.length} / {control.maxLength}
        </span>
      )}
    </div>
  );
}

function NumberControl({ label, control, value, onChange, disabled }: ControlProps) {
  // A number field hides text that is not a number yet ("1.", "-"): it reads as empty. The field is
  // given back exactly what it reads, so it is never written to while such text is in it.
  const [text, setText] = useDraft(value, (current) =>
    typeof current === 'number' ? String(current) : '',
  );
  return (
    <Input
      aria-label={label}
      type="number"
      className={cn(field, 'invalid:border-destructive')}
      placeholder="Edit number..."
      min={control.min}
      max={control.max}
      step={control.step}
      disabled={disabled}
      value={text}
      onChange={({ target }) => {
        // Text that is not a number yet changes nothing. An emptied field is no value.
        if (target.validity.badInput) return setText(target.value);
        const next = target.value === '' ? undefined : Number(target.value);
        setText(target.value, next);
        onChange(next);
      }}
    />
  );
}

function RangeControl({ label, control, value, onChange, disabled }: ControlProps) {
  const { min = 0, max = 100, step = 1 } = control;
  const decimals = String(step).split('.')[1]?.length ?? 0;
  return (
    <div className="flex h-8 items-center gap-2.5 text-[12px] tabular-nums">
      <span>{min}</span>
      <Slider
        aria-label={label}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={[typeof value === 'number' ? value : min]}
        onValueChange={(next) => onChange(typeof next === 'number' ? next : next[0])}
      />
      {/* As wide as it can get, so the slider keeps its width while it is dragged. */}
      <span
        className="shrink-0 text-right whitespace-nowrap"
        style={{ minWidth: `${(String(max).length + (decimals && decimals + 1)) * 2 + 3}ch` }}
      >
        {typeof value === 'number' ? value.toFixed(decimals) : '--'} / {max}
      </span>
    </div>
  );
}

/** The six-digit hex of a colour written as hex or `rgb()`: the one spelling the browser's picker takes. */
function toHex(color: unknown) {
  const text = typeof color === 'string' ? color.trim() : '';
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])[0-9a-f]?$/i.exec(text);
  if (short)
    return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase();
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(text)) return text.slice(0, 7).toLowerCase();
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(text);
  return rgb
    ? `#${rgb
        .slice(1, 4)
        .map((part) => Math.min(255, Number(part)).toString(16).padStart(2, '0'))
        .join('')}`
    : undefined;
}

function ColorControl({ label, control, value, onChange, disabled }: ControlProps) {
  const presets = useId();
  return (
    <div
      className={cn(
        'border-input bg-background focus-within:border-ring focus-within:ring-ring/50 flex h-8 items-center gap-2 rounded-lg border px-2 focus-within:ring-3',
        disabled && 'opacity-50',
      )}
    >
      {/* The swatch shows the colour in whatever spelling it has; the browser's own picker sits on top of it. */}
      <span className="relative size-4 shrink-0 overflow-hidden rounded-sm bg-[repeating-conic-gradient(#d9d9d9_0_25%,#fff_0_50%)] bg-size-[8px_8px]">
        <span
          className="absolute inset-0 rounded-sm shadow-[inset_0_0_0_1px_rgb(128_128_128/0.4)]"
          style={{ background: typeof value === 'string' ? value : undefined }}
        />
        <input
          type="color"
          aria-label={`${label} with the color picker`}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          list={control.presetColors && presets}
          disabled={disabled}
          value={toHex(value) ?? '#ffffff'}
          onChange={(event) => onChange(event.target.value)}
        />
      </span>
      {control.presetColors && (
        <datalist id={presets}>
          {control.presetColors
            .map((color) => toHex(color))
            .map((color) => color && <option key={color} value={color} />)}
        </datalist>
      )}
      <input
        aria-label={label}
        className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-[13px] outline-none"
        placeholder="Choose color..."
        disabled={disabled}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => onChange(event.target.value || undefined)}
      />
    </div>
  );
}

/**
 * A date and a time, in UTC. The server renders this field too, and it cannot know the time zone
 * of the browser: in UTC both write the same text, so nothing changes after the first paint.
 */
function DateControl({ label, value, onChange, disabled }: ControlProps) {
  const date =
    value === undefined || value === null ? undefined : new Date(value as Date | number | string);
  const valid = date !== undefined && !Number.isNaN(date.getTime());
  return (
    <div className="flex items-center gap-2">
      <Input
        aria-label={label}
        type="datetime-local"
        className={cn(field, 'w-auto')}
        max="9999-12-31T23:59"
        disabled={disabled}
        value={valid ? date.toISOString().slice(0, 16) : ''}
        onChange={(event) => {
          const next = new Date(`${event.target.value}Z`);
          if (Number.isNaN(next.getTime())) return onChange(undefined);
          // An arg that was a timestamp or a string stays one; anything else becomes a date.
          onChange(
            typeof value === 'number'
              ? next.getTime()
              : typeof value === 'string'
                ? next.toISOString()
                : next,
          );
        }}
      />
      <span className="text-muted-foreground text-[12px]">UTC</span>
    </div>
  );
}

function FileControl({ label, control, value, onChange, disabled }: ControlProps) {
  const input = useRef<HTMLInputElement>(null);
  // A file field cannot be given a value, only emptied: it is emptied when the arg is.
  useEffect(() => {
    if (value === undefined && input.current) input.current.value = '';
  }, [value]);
  return (
    <Input
      ref={input}
      aria-label={label}
      type="file"
      multiple
      accept={control.accept ?? 'image/*'}
      className={cn(field, 'h-auto file:mr-2.5 file:text-[13px]')}
      disabled={disabled}
      onChange={(event) => {
        if (Array.isArray(value))
          for (const url of value)
            if (typeof url === 'string' && url.startsWith('blob:')) URL.revokeObjectURL(url);
        // The story gets URLs it can load, as in Storybook. They live as long as this page does.
        onChange(Array.from(event.target.files ?? [], (file) => URL.createObjectURL(file)));
      }}
    />
  );
}

const optionLabel =
  'flex cursor-pointer items-center gap-1.5 leading-5 has-disabled:cursor-not-allowed has-disabled:opacity-50';
const optionList = (control: Control) =>
  control.type.startsWith('inline') ? 'flex flex-wrap gap-x-[15px] gap-y-2' : 'flex flex-col gap-2';
const indexOf = (options: Option[], value: unknown) =>
  options.findIndex((option) => sameArg(option.value, value));
const includes = (values: unknown, value: unknown) =>
  Array.isArray(values) && values.some((item) => sameArg(item, value));

function RadioControl({ label, control, value, onChange, disabled }: ControlProps) {
  const options = control.options!;
  const selected = indexOf(options, value);
  return (
    <RadioGroup
      aria-label={label}
      className={optionList(control)}
      disabled={disabled}
      value={selected === -1 ? null : String(selected)}
      onValueChange={(index) => onChange(options[Number(index)].value)}
    >
      {options.map((option, index) => (
        <label key={index} className={optionLabel}>
          <RadioGroupItem value={String(index)} className="bg-background size-3.5" />
          {option.label}
        </label>
      ))}
    </RadioGroup>
  );
}

function CheckControl({ label, control, value, onChange, disabled }: ControlProps) {
  const options = control.options!;
  return (
    <div role="group" aria-label={label} className={optionList(control)}>
      {options.map((option, index) => (
        <label key={index} className={optionLabel}>
          {/* The value lists what is checked in the order of the options, whatever was clicked first. */}
          <Checkbox
            className="bg-background size-3.5"
            disabled={disabled}
            checked={includes(value, option.value)}
            onCheckedChange={(checked) =>
              onChange(
                options
                  .filter((other) => (other === option ? checked : includes(value, other.value)))
                  .map((other) => other.value),
              )
            }
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}

function SelectControl({ label, control, value, onChange, disabled }: ControlProps) {
  const options = control.options!;
  const selected = indexOf(options, value);
  return (
    <NativeSelect
      aria-label={label}
      className="bg-background w-full rounded-lg text-[13px] [&>select]:text-[13px]"
      disabled={disabled}
      value={selected === -1 ? '' : String(selected)}
      onChange={(event) => onChange(options[Number(event.target.value || -1)]?.value)}
    >
      {/* Choosing this one again takes the value away. */}
      <NativeSelectOption value="">Choose option...</NativeSelectOption>
      {options.map((option, index) => (
        <NativeSelectOption key={index} value={String(index)}>
          {option.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function MultiSelectControl({ label, control, value, onChange, disabled }: ControlProps) {
  const options = control.options!;
  return (
    <select
      multiple
      aria-label={label}
      className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-lg border text-[13px] outline-none focus-visible:ring-3 disabled:opacity-50 [&>option]:px-2.5 [&>option]:py-1.5 [&>option:checked]:bg-[linear-gradient(var(--accent),var(--accent))] [&>option:checked]:font-bold [&>option:checked]:text-primary"
      size={Math.min(options.length, 6)}
      disabled={disabled}
      value={options.flatMap((option, index) =>
        includes(value, option.value) ? [String(index)] : [],
      )}
      onChange={(event) =>
        onChange(
          Array.from(event.target.selectedOptions, (option) => options[Number(option.value)].value),
        )
      }
    >
      {options.map((option, index) => (
        <option key={index} value={String(index)}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

const isContainer = (value: unknown): value is Record<string, unknown> | unknown[] =>
  typeof value === 'object' && value !== null && !(value instanceof Date);
const toJson = (value: unknown) => (value === undefined ? '' : JSON.stringify(value));
/**
 * What was typed into a field of the tree: JSON where it reads as a number, a boolean, null or a
 * quoted string, and otherwise the text itself. An object or an array is written in the raw text:
 * here it would replace the field that is being typed in.
 */
const fromText = (text: string): unknown => {
  try {
    const value = JSON.parse(text);
    return isContainer(value) ? text : value;
  } catch {
    return text;
  }
};

const mono = 'font-mono text-[12px] leading-5';

/** A value that is not an object or an array: a field as wide as its text. */
function Leaf({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled: boolean;
}) {
  const [text, setText] = useDraft(value, toJson);
  return (
    <input
      aria-label={label}
      className={cn(
        mono,
        'hover:bg-secondary focus:bg-background focus:ring-ring field-sizing-content min-w-6 rounded-sm px-1 outline-none focus:ring-1',
        typeof value === 'string' ? 'text-[#1a7f37] dark:text-[#7ee787]' : 'text-primary',
      )}
      spellCheck={false}
      disabled={disabled}
      value={text}
      onChange={(event) => {
        const next = fromText(event.target.value);
        setText(event.target.value, next);
        onChange(next);
      }}
    />
  );
}

function Node({
  name,
  path,
  value,
  onChange,
  disabled,
}: {
  name?: string;
  path: string;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(true);
  const key = name !== undefined && <span className="text-foreground/70">{name} : </span>;
  if (!isContainer(value)) {
    return (
      <div className={cn(mono, 'flex items-center pl-4 whitespace-pre')}>
        {key}
        <Leaf label={path} value={value} onChange={onChange} disabled={disabled} />
      </div>
    );
  }
  const entries = Object.entries(value);
  const set = (entry: string, next: unknown) =>
    onChange(Array.isArray(value) ? value.with(Number(entry), next) : { ...value, [entry]: next });
  return (
    <div className={mono}>
      <button
        type="button"
        className="hover:bg-secondary flex items-center rounded-sm pr-1 whitespace-pre outline-none focus-visible:ring-1"
        aria-label={`${path}, ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? (
          <ChevronSmallDownIcon className="text-muted-foreground mx-0.5 size-3" />
        ) : (
          <ChevronSmallRightIcon className="text-muted-foreground mx-0.5 size-3" />
        )}
        {key}
        <span className="text-muted-foreground">
          {Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`}
        </span>
      </button>
      {open && (
        <div className="border-border ml-[7px] border-l pl-1">
          {entries.map(([entry, inner]) => (
            <Node
              key={entry}
              name={entry}
              path={`${path}.${entry}`}
              value={inner}
              onChange={(next) => set(entry, next)}
              disabled={disabled}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** The whole value as JSON text. The story keeps its last valid value while the text is not JSON. */
function RawJson({ label, value, onChange, disabled }: Omit<ControlProps, 'control'>) {
  const [text, setText] = useDraft(value, (current) =>
    current === undefined ? '' : JSON.stringify(current, null, 2),
  );
  const parse = (written: string): unknown =>
    written.trim() === '' ? undefined : JSON.parse(written);
  let invalid = false;
  try {
    parse(text);
  } catch {
    invalid = true;
  }
  return (
    <Textarea
      aria-label={label}
      aria-invalid={invalid}
      rows={3}
      className={cn(field, mono, 'h-auto min-h-16 md:text-[12px]')}
      placeholder="Edit JSON..."
      spellCheck={false}
      disabled={disabled}
      value={text}
      onChange={(event) => {
        try {
          const next = parse(event.target.value);
          setText(event.target.value, next);
          onChange(next);
        } catch {
          setText(event.target.value);
        }
      }}
    />
  );
}

/** Storybook's object control: a tree whose values are edited in place, and the same value as raw JSON. */
function ObjectControl({ label, value, onChange, disabled }: ControlProps) {
  // Only an object or an array has a tree. A value that starts without one is written as raw text, and
  // stays raw text while it is typed: the field does not turn into a tree under the caret.
  const [raw, setRaw] = useState(!isContainer(value));
  // Keys are added and removed in the raw text.
  const tree = isContainer(value) && !raw;
  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        {tree ? (
          <Node path={label} value={value} onChange={onChange} disabled={disabled} />
        ) : (
          <RawJson label={label} value={value} onChange={onChange} disabled={disabled} />
        )}
      </div>
      {isContainer(value) && (
        <Button
          variant="outline"
          size="xs"
          className="text-[10px] font-bold tracking-wider"
          aria-pressed={raw}
          aria-label={`${label} as raw JSON`}
          onClick={() => setRaw(!raw)}
        >
          RAW
        </Button>
      )}
    </div>
  );
}

const CONTROLS: Record<Control['type'], ComponentType<ControlProps>> = {
  boolean: BooleanControl,
  text: TextControl,
  number: NumberControl,
  range: RangeControl,
  color: ColorControl,
  date: DateControl,
  object: ObjectControl,
  file: FileControl,
  radio: RadioControl,
  'inline-radio': RadioControl,
  check: CheckControl,
  'inline-check': CheckControl,
  select: SelectControl,
  'multi-select': MultiSelectControl,
};

export function ControlFor(props: ControlProps): ReactNode {
  const Component = CONTROLS[props.control.type];
  return <Component {...props} />;
}
