import { useState } from 'react';
import { fn } from 'turbobook/test';

import preview from '../../../.turbobook/preview.tsx';
import { ControlFor, type ControlProps } from './controls.tsx';

/** A control takes a value and reports the next one. This holds the value, as the session does in the panel. */
function Held({ value: first, onChange, ...props }: ControlProps) {
  const [value, setValue] = useState(first);
  const change = (next: unknown) => {
    setValue(next);
    onChange(next);
  };
  return <ControlFor {...props} value={value} onChange={change} />;
}

const SIZES = ['small', 'medium', 'large'].map((size) => ({ label: size, value: size }));

const meta = preview.meta({
  title: 'Panels/Controls/Control',
  component: ControlFor,
  render: (args) => <Held {...args} />,
  // As wide as the column of the table it stands in.
  decorators: [(Story) => <div className="w-72 text-[13px]">{Story()}</div>],
  args: {
    label: 'Set value',
    control: { type: 'text' },
    value: undefined,
    disabled: false,
    onChange: fn(),
  },
  argTypes: { value: { control: 'object' } },
});

export const BooleanControl = meta.story({
  name: 'Boolean',
  args: { control: { type: 'boolean' }, value: false },
  play: async ({ args, canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'true' }));
    expect(args.onChange).toHaveBeenLastCalledWith(true);
    expect(canvas.getByRole('button', { name: 'true' })).toHaveAttribute('aria-pressed', 'true');
  },
});

/** A boolean that has no value yet is neither. */
export const BooleanWithoutAValue = meta.story({ args: { control: { type: 'boolean' } } });

export const Text = meta.story({
  args: { value: 'Button' },
  play: async ({ args, canvas, userEvent, expect }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Set value' }), '!');
    expect(args.onChange).toHaveBeenLastCalledWith('Button!');
  },
});

/** A text with a limit counts, and says when it is reached. */
export const TextAtItsLimit = meta.story({
  args: { control: { type: 'text', maxLength: 12 }, value: 'Twelve chars' },
});

export const NumberControl = meta.story({
  name: 'Number',
  args: { control: { type: 'number', min: 0, max: 10 }, value: 3 },
  play: async ({ args, canvas, userEvent, expect }) => {
    const field = canvas.getByRole('spinbutton', { name: 'Set value' });
    await userEvent.clear(field);
    // An emptied field is no value.
    expect(args.onChange).toHaveBeenLastCalledWith(undefined);
    await userEvent.type(field, '7');
    expect(args.onChange).toHaveBeenLastCalledWith(7);
  },
});

export const Range = meta.story({
  args: { control: { type: 'range', min: 0, max: 10, step: 0.5 }, value: 2.5 },
  play: async ({ args, canvas, userEvent, expect }) => {
    canvas.getByRole('slider', { name: 'Set value' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(args.onChange).toHaveBeenLastCalledWith(3);
    expect(canvas.getByText('3.0 / 10')).toBeVisible();
  },
});

/** The swatch shows the colour in whatever spelling it has. The browser's own picker sits on top of it. */
export const Color = meta.story({
  args: {
    control: { type: 'color', presetColors: ['#ff4785', '#1ea7fd', '#66bf3c'] },
    value: '#ff4785',
  },
  play: async ({ args, canvas, userEvent, expect }) => {
    const field = canvas.getByRole('textbox', { name: 'Set value' });
    await userEvent.clear(field);
    await userEvent.type(field, 'rebeccapurple');
    expect(args.onChange).toHaveBeenLastCalledWith('rebeccapurple');
  },
});

/** A date and a time in UTC, whatever the time zone of the browser. */
export const DateControl = meta.story({
  name: 'Date',
  args: { control: { type: 'date' }, value: new Date('2026-01-15T09:30:00Z') },
  play: ({ canvas, expect }) => {
    expect(canvas.getByLabelText('Set value')).toHaveValue('2026-01-15T09:30');
  },
});

/** An object is a tree whose values are edited in place, or the same value as raw JSON. */
export const ObjectControl = meta.story({
  name: 'Object',
  args: {
    control: { type: 'object' },
    value: { name: 'Ada', tags: ['math', 'engines'], active: true, visits: 3 },
  },
  play: async ({ args, canvas, userEvent, expect }) => {
    const name = canvas.getByRole('textbox', { name: 'Set value.name' });
    await userEvent.clear(name);
    await userEvent.type(name, 'Grace');
    expect(args.onChange).toHaveBeenLastCalledWith({
      name: 'Grace',
      tags: ['math', 'engines'],
      active: true,
      visits: 3,
    });
    await userEvent.click(canvas.getByRole('button', { name: 'Set value as raw JSON' }));
    expect(canvas.getByRole('textbox', { name: 'Set value' })).toHaveValue(
      JSON.stringify(
        { name: 'Grace', tags: ['math', 'engines'], active: true, visits: 3 },
        null,
        2,
      ),
    );
  },
});

/** Text that is not JSON yet is marked, and the story keeps the last value that was. */
export const ObjectAsTextThatIsNotJson = meta.story({
  args: { control: { type: 'object' }, value: undefined },
  play: async ({ args, canvas, userEvent, expect }) => {
    const field = canvas.getByRole('textbox', { name: 'Set value' });
    await userEvent.type(field, '{{"a": 1');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(args.onChange).not.toHaveBeenCalled();
  },
});

export const FileControl = meta.story({
  name: 'File',
  args: { control: { type: 'file', accept: 'image/*' } },
});

export const Radio = meta.story({
  args: { control: { type: 'radio', options: SIZES }, value: 'medium' },
  play: async ({ args, canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('radio', { name: 'large' }));
    expect(args.onChange).toHaveBeenLastCalledWith('large');
  },
});
export const InlineRadio = meta.story({
  args: { control: { type: 'inline-radio', options: SIZES }, value: 'medium' },
});

/** The value lists what is checked in the order of the options, whatever was clicked first. */
export const Check = meta.story({
  args: { control: { type: 'check', options: SIZES }, value: ['large'] },
  play: async ({ args, canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('checkbox', { name: 'small' }));
    expect(args.onChange).toHaveBeenLastCalledWith(['small', 'large']);
  },
});
export const InlineCheck = meta.story({
  args: { control: { type: 'inline-check', options: SIZES }, value: ['small', 'medium'] },
});

export const Select = meta.story({
  args: { control: { type: 'select', options: SIZES }, value: 'small' },
  play: async ({ args, canvas, userEvent, expect }) => {
    const select = canvas.getByRole('combobox', { name: 'Set value' });
    await userEvent.selectOptions(select, 'large');
    expect(args.onChange).toHaveBeenLastCalledWith('large');
    // Choosing the first option takes the value away.
    await userEvent.selectOptions(select, 'Choose option...');
    expect(args.onChange).toHaveBeenLastCalledWith(undefined);
  },
});

export const MultiSelect = meta.story({
  args: { control: { type: 'multi-select', options: SIZES }, value: ['medium'] },
  play: async ({ args, canvas, userEvent, expect }) => {
    await userEvent.selectOptions(canvas.getByRole('listbox', { name: 'Set value' }), ['large']);
    expect(args.onChange).toHaveBeenLastCalledWith(['medium', 'large']);
  },
});

const EVERY: ControlProps['control'][] = [
  { type: 'boolean' },
  { type: 'text' },
  { type: 'number' },
  { type: 'range' },
  { type: 'color' },
  { type: 'date' },
  { type: 'object' },
  { type: 'file' },
  { type: 'inline-radio', options: SIZES },
  { type: 'inline-check', options: SIZES },
  { type: 'select', options: SIZES },
  { type: 'multi-select', options: SIZES },
];
const VALUES: Record<string, unknown> = {
  boolean: true,
  text: 'Button',
  number: 3,
  range: 40,
  color: '#ff4785',
  date: new Date('2026-01-15T09:30:00Z'),
  object: { name: 'Ada' },
  'inline-radio': 'medium',
  'inline-check': ['small'],
  select: 'small',
  'multi-select': ['medium'],
};

/** A row that is read-only shows its value, and no control of it can change it. */
export const Disabled = meta.story({
  render: (args) => (
    <div className="flex flex-col gap-4">
      {EVERY.map((control) => (
        <ControlFor
          key={control.type}
          {...args}
          label={`Set ${control.type}`}
          control={control}
          value={VALUES[control.type]}
          disabled
        />
      ))}
    </div>
  ),
  play: async ({ args, canvas, userEvent, expect }) => {
    await userEvent
      .setup({ pointerEventsCheck: 0 })
      .click(canvas.getByRole('button', { name: 'false' }));
    expect(args.onChange).not.toHaveBeenCalled();
  },
});
