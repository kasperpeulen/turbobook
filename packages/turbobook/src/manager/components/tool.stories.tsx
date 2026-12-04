import { ShareAltIcon, SyncIcon } from '@storybook/icons';
import { fn } from 'turbobook/test';

import preview from '../../../.turbobook/preview.tsx';
import { Tool } from './tool.tsx';

const onPress = fn().mockName('onPress');

const meta = preview.meta({
  title: 'Shell/Tool',
  component: Tool,
  parameters: { layout: 'centered' },
  decorators: [(Story) => <div className="p-10">{Story()}</div>],
  // The spy is inside an element, not an arg of its own, so a run does not start it afresh by itself.
  beforeEach: () => void onPress.mockClear(),
  args: {
    label: 'Reload story',
    children: (
      <button type="button" onClick={onPress}>
        <SyncIcon />
      </button>
    ),
  },
});

/** An icon button. Its label is its name for a screen reader, and its tooltip. */
export const Default = meta.story({
  play: async ({ canvas, screen, userEvent, expect, waitFor }) => {
    const button = canvas.getByRole('button', { name: 'Reload story' });
    // The tooltip shows when the pointer has rested on the button for a moment.
    await userEvent.hover(button);
    await waitFor(() => expect(screen.getByText('Reload story')).toBeVisible());
    // A press closes it, and it stays closed until the pointer leaves and comes back.
    await userEvent.click(button);
    expect(onPress).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByText('Reload story')).toBeNull());
    await userEvent.unhover(button);
    await userEvent.hover(button);
    await waitFor(() => expect(screen.getByText('Reload story')).toBeVisible());
  },
});

/** A tool that is on: a switch of the toolbar, a menu whose value was changed. */
export const Active = meta.story({
  args: { active: true },
  play: ({ canvas, expect }) => {
    expect(canvas.getByRole('button', { name: 'Reload story' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
});

/** The same look on a link. */
export const AsALink = meta.story({
  args: {
    label: 'Open the story page in a new tab',
    children: (
      <a href="https://storybook.js.org" target="_blank" rel="noreferrer">
        <ShareAltIcon />
      </a>
    ),
  },
  play: ({ canvas, expect }) => {
    expect(canvas.getByRole('link', { name: 'Open the story page in a new tab' })).toHaveAttribute(
      'href',
      'https://storybook.js.org',
    );
  },
});
