import preview from '../../../../.turbobook/preview.tsx';
import { fn } from 'turbobook/test';

import { Checkbox } from './checkbox.tsx';

const meta = preview.meta({
  title: 'Shadcn/Checkbox',
  tags: ['autodocs'],
  component: Checkbox,
  args: { 'aria-label': 'Accept', onCheckedChange: fn() },
});

export const Unchecked = meta.story({
  play: async ({ args, canvas, userEvent, expect }) => {
    const checkbox = canvas.getByRole('checkbox', { name: 'Accept' });
    await userEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(args.onCheckedChange).toHaveBeenCalledWith(true, expect.anything());
    await userEvent.keyboard(' ');
    expect(checkbox).not.toBeChecked();
  },
});

export const Checked = meta.story({ args: { defaultChecked: true } });
export const Disabled = meta.story({ args: { disabled: true } });
export const CheckedAndDisabled = meta.story({ args: { defaultChecked: true, disabled: true } });
export const Invalid = meta.story({ args: { 'aria-invalid': true } });

/** With a label, as the Controls panel shows a list of options. */
export const WithLabel = meta.story({
  render: (args) => (
    <label className="flex w-fit items-center gap-2 text-[13px]">
      <Checkbox {...args} aria-label={undefined} />
      Show the grid
    </label>
  ),
  play: async ({ canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByText('Show the grid'));
    expect(canvas.getByRole('checkbox', { name: 'Show the grid' })).toBeChecked();
  },
});
