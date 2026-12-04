import { fn } from 'turbobook/test';

import preview from '../../../../.turbobook/preview.tsx';
import { Slider } from './slider.tsx';

const meta = preview.meta({
  title: 'Shadcn/Slider',
  tags: ['autodocs'],
  component: Slider,
  args: {
    'aria-label': 'Opacity',
    defaultValue: [40],
    min: 0,
    max: 100,
    step: 1,
    onValueChange: fn(),
  },
  decorators: [(Story) => <div className="w-64 py-2">{Story()}</div>],
});

export const Default = meta.story({
  play: async ({ args, canvas, userEvent, expect }) => {
    const thumb = canvas.getByRole('slider', { name: 'Opacity' });
    thumb.focus();
    await userEvent.keyboard('{ArrowRight}{ArrowRight}');
    expect(thumb).toHaveValue('42');
    await userEvent.keyboard('{Home}');
    expect(thumb).toHaveValue('0');
    expect(args.onValueChange).toHaveBeenCalledTimes(3);
  },
});

/** Two values are a range, with a thumb at each end. */
export const Range = meta.story({ args: { 'aria-label': 'Price', defaultValue: [20, 70] } });
export const Steps = meta.story({ args: { defaultValue: [50], step: 25 } });
export const Disabled = meta.story({ args: { disabled: true } });
export const Vertical = meta.story({
  args: { orientation: 'vertical' },
  decorators: [(Story) => <div className="h-40">{Story()}</div>],
});
