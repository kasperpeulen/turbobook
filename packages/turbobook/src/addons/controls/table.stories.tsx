import { fn } from 'turbobook/test';

import preview from '../../../.turbobook/preview.tsx';
import type { Row } from './rows.ts';
import { ControlsTable } from './table.tsx';

const row = (name: string, more: Partial<Row>): Row => ({
  name,
  description: '',
  required: false,
  type: 'string',
  readonly: false,
  ...more,
});

/** A row for every way to arrange one: required, with a default, without a control, in a section, in a section of a section, under a condition. */
export const ROWS: Row[] = [
  row('label', {
    description: 'The text of the button.',
    required: true,
    control: { type: 'text' },
    value: 'Button',
  }),
  row('primary', {
    description: 'Is this the principal call to action on the page?',
    type: 'boolean',
    defaultValue: 'false',
    control: { type: 'boolean' },
    value: true,
  }),
  row('size', {
    description: 'How large should the button be?',
    type: "'small' | 'medium' | 'large'",
    defaultValue: "'medium'",
    control: {
      type: 'inline-radio',
      options: ['small', 'medium', 'large'].map((size) => ({ label: size, value: size })),
    },
    value: 'medium',
  }),
  row('icon', {
    description: 'Only a primary button has an icon.',
    type: "'plus' | 'check' | 'arrow' | 'star' | 'heart' | 'bell' | 'gear' | 'user' | 'lock' | 'moon'",
    if: { arg: 'primary' },
    control: {
      type: 'select',
      options: ['plus', 'check', 'arrow'].map((icon) => ({ label: icon, value: icon })),
    },
  }),
  row('onClick', {
    description: 'Called when the button is pressed.',
    type: '(event: MouseEvent) => void',
  }),
  row('backgroundColor', {
    description: 'The colour behind the label.',
    category: 'Appearance',
    control: { type: 'color' },
  }),
  row('padding', {
    type: 'number',
    defaultValue: '8',
    category: 'Appearance',
    subcategory: 'Spacing',
    control: { type: 'range', min: 0, max: 32, step: 1 },
    value: 8,
  }),
  row('gap', {
    type: 'number',
    category: 'Appearance',
    subcategory: 'Spacing',
    control: { type: 'number' },
    readonly: true,
    value: 4,
  }),
];
const OWN = { label: 'Button', primary: true, size: 'medium', padding: 8, gap: 4 };

const meta = preview.meta({
  title: 'Panels/Controls/Table',
  component: ControlsTable,
  parameters: { layout: 'fullscreen' },
  args: { rows: ROWS, own: OWN, args: {}, globals: {}, onChange: fn(), onReset: fn() },
});

/** A row per arg: its name, what it is, its default and its control. Nothing was changed yet, so there is nothing to reset. */
export const Default = meta.story({
  decorators: [(Story) => <div className="w-[1000px]">{Story()}</div>],
  play: async ({ args, canvas, userEvent, expect }) => {
    expect(canvas.getByRole('button', { name: 'Reset controls' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'false' }));
    expect(args.onChange).toHaveBeenLastCalledWith('primary', false);
    // A union of more than eight shows the first eight.
    await userEvent.click(canvas.getByRole('button', { name: 'Show 2 more...' }));
    expect(canvas.getByText("'moon'")).toBeVisible();
  },
});

/** The args that replace the story's own are what the controls show. A row whose condition no longer holds is gone. */
export const WithChanges = meta.story({
  decorators: [(Story) => <div className="w-[1000px]">{Story()}</div>],
  args: { args: { label: 'Send', primary: false, backgroundColor: '#ff4785' } },
  play: async ({ args, canvas, userEvent, expect }) => {
    expect(canvas.getByRole('textbox', { name: 'Set label' })).toHaveValue('Send');
    expect(canvas.queryByRole('combobox', { name: 'Set icon' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Reset controls' }));
    expect(args.onReset).toHaveBeenCalledOnce();
  },
});

/** A section folds, and then says how many rows it holds. */
export const WithAFoldedSection = meta.story({
  decorators: [(Story) => <div className="w-[1000px]">{Story()}</div>],
  play: async ({ canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('button', { name: /Spacing/ }));
    expect(canvas.queryByRole('slider', { name: 'Set padding' })).toBeNull();
    expect(canvas.getByRole('button', { name: /Spacing/ })).toHaveTextContent('2 items');
  },
});

/** Under 768 px of its own width (not the window's) the description and the default go. */
export const Medium = meta.story({
  decorators: [(Story) => <div className="border-border w-[600px] border-r">{Story()}</div>],
});

/** Under 448 px the control moves below the name: the panel at the right of the canvas, a phone. */
export const Narrow = meta.story({
  decorators: [(Story) => <div className="border-border w-[360px] border-r">{Story()}</div>],
});

/**
 * The story is drawn by JSX someone typed, which has its props written in it: the controls would
 * change nothing, so they are off and say why. Reset puts back the code, and the controls with it.
 */
export const WithTheCodeEdited = meta.story({
  decorators: [(Story) => <div className="w-[1000px]">{Story()}</div>],
  args: { edited: true, off: true },
  play: async ({ args, canvas, userEvent, expect }) => {
    expect(canvas.getByTestId('controls-off')).toBeVisible();
    expect(canvas.getByRole('textbox', { name: 'Set label' })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: 'Reset controls' }));
    expect(args.onReset).toHaveBeenCalledOnce();
  },
});

export const NoControls = meta.story({
  args: { rows: [], own: {} },
  decorators: [(Story) => <div className="h-64">{Story()}</div>],
});
