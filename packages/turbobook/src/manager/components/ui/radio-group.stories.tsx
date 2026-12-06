import { fn } from 'turbobook/test';

import preview from '../../../../.turbobook/preview.tsx';
import { RadioGroup, RadioGroupItem } from './radio-group.tsx';

const meta = preview.meta({
  title: 'Shadcn/Radio Group',
  tags: ['autodocs'],
  component: RadioGroup,
  args: {
    'aria-label': 'Size',
    defaultValue: 'medium',
    onValueChange: fn(),
    children: (
      <>
        <label className="flex w-fit items-center gap-2 text-[13px]">
          <RadioGroupItem value="small" />
          small
        </label>
        <label className="flex w-fit items-center gap-2 text-[13px]">
          <RadioGroupItem value="medium" />
          medium
        </label>
        <label className="flex w-fit items-center gap-2 text-[13px]">
          <RadioGroupItem value="large" />
          large
        </label>
      </>
    ),
  },
});

export const Default = meta.story({
  play: async ({ args, canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('radio', { name: 'large' }));
    expect(canvas.getByRole('radio', { name: 'large' })).toBeChecked();
    expect(canvas.getByRole('radio', { name: 'medium' })).not.toBeChecked();
    expect(args.onValueChange).toHaveBeenCalledWith('large', expect.anything());
    // The arrow keys walk the group.
    await userEvent.keyboard('{ArrowUp}');
    expect(canvas.getByRole('radio', { name: 'medium' })).toBeChecked();
  },
});

export const NothingChosen = meta.story({ args: { defaultValue: undefined } });
export const Disabled = meta.story({ args: { disabled: true } });
export const InARow = meta.story({ args: { className: 'flex w-fit gap-4' } });
