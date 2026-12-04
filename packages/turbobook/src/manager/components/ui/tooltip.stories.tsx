import preview from '#turbobook';

import { Button } from './button.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip.tsx';

const meta = preview.meta({
  title: 'Shadcn/Tooltip',
  tags: ['autodocs'],
  component: Tooltip,
  parameters: { layout: 'centered' },
  // Room for the tooltip on every side of the button.
  decorators: [(Story) => <div className="p-12">{Story()}</div>],
  args: {
    children: (
      <>
        <TooltipTrigger render={<Button variant="outline" />}>Hover me</TooltipTrigger>
        <TooltipContent>Reload story</TooltipContent>
      </>
    ),
  },
});

/** Closed until the pointer is on the button, or the keyboard's focus. */
export const Closed = meta.story({
  play: async ({ canvas, screen, userEvent, expect, waitFor }) => {
    expect(screen.queryByText('Reload story')).toBeNull();
    await userEvent.hover(canvas.getByRole('button', { name: 'Hover me' }));
    // It fades in.
    const tooltip = await screen.findByText('Reload story');
    await waitFor(() => expect(tooltip).toBeVisible());
    await userEvent.unhover(canvas.getByRole('button', { name: 'Hover me' }));
    await waitFor(() => expect(screen.queryByText('Reload story')).toBeNull());
  },
});

export const Open = meta.story({ args: { defaultOpen: true } });

const side = (side: 'top' | 'right' | 'bottom' | 'left') =>
  meta.story({
    args: {
      defaultOpen: true,
      children: (
        <>
          <TooltipTrigger render={<Button variant="outline" />}>Hover me</TooltipTrigger>
          <TooltipContent side={side}>On the {side}</TooltipContent>
        </>
      ),
    },
  });
export const Right = side('right');
export const Bottom = side('bottom');
export const Left = side('left');
