import { fn } from 'turbobook/test';

import preview from '../../../../.turbobook/preview.tsx';
import { ToggleGroup, ToggleGroupItem } from './toggle-group.tsx';

const meta = preview.meta({
  title: 'Shadcn/Toggle Group',
  tags: ['autodocs'],
  component: ToggleGroup,
  args: {
    'aria-label': 'Align',
    defaultValue: ['center'],
    onValueChange: fn(),
    children: (
      <>
        <ToggleGroupItem value="left" className="capitalize">
          left
        </ToggleGroupItem>
        <ToggleGroupItem value="center" className="capitalize">
          center
        </ToggleGroupItem>
        <ToggleGroupItem value="right" className="capitalize">
          right
        </ToggleGroupItem>
      </>
    ),
  },
  argTypes: {
    variant: { control: 'inline-radio', options: ['default', 'outline'] },
    size: { control: 'inline-radio', options: ['sm', 'default', 'lg'] },
  },
});

/** One of the group is pressed at a time. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'right' }));
    expect(canvas.getByRole('button', { name: 'right' })).toHaveAttribute('aria-pressed', 'true');
    expect(canvas.getByRole('button', { name: 'center' })).toHaveAttribute('aria-pressed', 'false');
    expect(args.onValueChange).toHaveBeenCalledWith(['right'], expect.anything());
  },
});

export const Multiple = meta.story({
  args: { multiple: true, defaultValue: ['left', 'right'] },
  play: async ({ canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'center' }));
    for (const side of ['left', 'center', 'right'])
      expect(canvas.getByRole('button', { name: side })).toHaveAttribute('aria-pressed', 'true');
  },
});

export const Outline = meta.story({ args: { variant: 'outline' } });
/** Without room between them the items are one control. */
export const Joined = meta.story({ args: { variant: 'outline', spacing: 0 } });
export const Small = meta.story({ args: { variant: 'outline', spacing: 0, size: 'sm' } });
export const Vertical = meta.story({
  args: { variant: 'outline', spacing: 0, orientation: 'vertical' },
});
export const Disabled = meta.story({ args: { variant: 'outline', disabled: true } });
