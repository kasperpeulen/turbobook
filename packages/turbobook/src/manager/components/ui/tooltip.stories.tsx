import preview from '../../../../.turbobook/preview.tsx';
import { Button } from './button.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip.tsx';

const meta = preview.meta({
  title: 'Shadcn/Tooltip',
  tags: ['autodocs'],
  component: Tooltip,
  // What it is a tooltip of, and what it says: one of each, in that order.
  subcomponents: (
    <Tooltip>
      <TooltipTrigger>Trigger</TooltipTrigger>
      <TooltipContent>Tooltip</TooltipContent>
    </Tooltip>
  ),
  parameters: { layout: 'centered' },
  // Room for the tooltip on every side of the button.
  decorators: [(Story) => <div className="p-12">{Story()}</div>],
});

/** A tooltip comes a moment after the pointer: a story that shows one waits until it is on the page. */
const shown = () => {
  if (!document.querySelector('[data-slot="tooltip-content"]'))
    throw new Error('The tooltip is not shown yet.');
};

/** Closed until the pointer is on the button, or the keyboard's focus. */
export const Closed = meta.story(() => (
  <Tooltip>
    <TooltipTrigger render={<Button variant="outline" />}>Hover me</TooltipTrigger>
    <TooltipContent>Reload story</TooltipContent>
  </Tooltip>
));

export const Open = meta.story({
  render: () => (
    <Tooltip>
      <TooltipTrigger render={<Button variant="outline" />}>Hover me</TooltipTrigger>
      <TooltipContent>Reload story</TooltipContent>
    </Tooltip>
  ),
  // The story shows the tooltip, and its code is the tooltip as it is written: a play function puts the pointer on the button.
  play: async ({ canvas, userEvent, waitFor }) => {
    await userEvent.hover(canvas.getByRole('button'));
    await waitFor(shown);
  },
});

export const Right = meta.story({
  render: () => (
    <Tooltip>
      <TooltipTrigger render={<Button variant="outline" />}>Hover me</TooltipTrigger>
      <TooltipContent side="right">On the right</TooltipContent>
    </Tooltip>
  ),
  play: async ({ canvas, userEvent, waitFor }) => {
    await userEvent.hover(canvas.getByRole('button'));
    await waitFor(shown);
  },
});

export const Bottom = meta.story({
  render: () => (
    <Tooltip>
      <TooltipTrigger render={<Button variant="outline" />}>Hover me</TooltipTrigger>
      <TooltipContent side="bottom">On the bottom</TooltipContent>
    </Tooltip>
  ),
  play: async ({ canvas, userEvent, waitFor }) => {
    await userEvent.hover(canvas.getByRole('button'));
    await waitFor(shown);
  },
});

export const Left = meta.story({
  render: () => (
    <Tooltip>
      <TooltipTrigger render={<Button variant="outline" />}>Hover me</TooltipTrigger>
      <TooltipContent side="left">On the left</TooltipContent>
    </Tooltip>
  ),
  play: async ({ canvas, userEvent, waitFor }) => {
    await userEvent.hover(canvas.getByRole('button'));
    await waitFor(shown);
  },
});
