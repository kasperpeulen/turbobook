import { GridIcon } from '@storybook/icons';
import { fn } from 'turbobook/test';

import preview from '../../../../.turbobook/preview.tsx';
import { Toggle } from './toggle.tsx';

const meta = preview.meta({
  title: 'Shadcn/Toggle',
  tags: ['autodocs'],
  component: Toggle,
  args: { children: 'Bold', onPressedChange: fn() },
  argTypes: {
    variant: { control: 'inline-radio', options: ['default', 'outline'] },
    size: { control: 'inline-radio', options: ['sm', 'default', 'lg'] },
  },
});

export const Default = meta.story({
  play: async ({ args, canvas, userEvent, expect }) => {
    const toggle = canvas.getByRole('button', { name: 'Bold' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(args.onPressedChange).toHaveBeenCalledWith(true, expect.anything());
  },
});

export const Pressed = meta.story({ args: { defaultPressed: true } });
export const Outline = meta.story({ args: { variant: 'outline' } });
export const Disabled = meta.story({ args: { disabled: true } });
export const WithIcon = meta.story({
  args: { 'aria-label': 'Show the grid', children: <GridIcon /> },
});

export const Sizes = meta.story({
  render: (args) => (
    <div className="flex items-end gap-3">
      <Toggle {...args} variant="outline" size="sm">
        sm
      </Toggle>
      <Toggle {...args} variant="outline" size="default">
        default
      </Toggle>
      <Toggle {...args} variant="outline" size="lg">
        lg
      </Toggle>
    </div>
  ),
});
