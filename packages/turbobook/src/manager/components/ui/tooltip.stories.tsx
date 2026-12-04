import preview from '../../../../.turbobook/preview.tsx';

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
    await waitFor(() => expect(screen.queryByText('Reload story')).toBeNull(), { timeout: 5000 });
  },
});

export const Open = meta.story({ args: { defaultOpen: true } });

const on = (side: 'right' | 'bottom' | 'left') => ({
  children: (
    <>
      <TooltipTrigger render={<Button variant="outline" />}>Hover me</TooltipTrigger>
      <TooltipContent side={side}>On the {side}</TooltipContent>
    </>
  ),
});
// Each is written as a story where it is exported: the index reads the file and does not run it.
export const Right = Open.extend({ args: on('right') });
export const Bottom = Open.extend({ args: on('bottom') });
export const Left = Open.extend({ args: on('left') });
