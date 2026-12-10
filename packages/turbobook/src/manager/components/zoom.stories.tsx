import { at, inManager } from '../../../.turbobook/in-manager.tsx';
import preview from '../../../.turbobook/preview.tsx';
import { Zoom } from './zoom.tsx';

const meta = preview.meta({
  title: 'Shell/Zoom',
  component: Zoom,
  parameters: { layout: 'padded', ...inManager({}) },
  // The controls open under the button.
  decorators: [(Story) => <div className="min-h-64">{Story()}</div>],
});

/**
 * The percentage, and behind it a field to type one, zoom in and out by Storybook's steps, and
 * three levels with their keys. The zoom is the manager's global `zoom`: the URL says it while it
 * is not 100%.
 */
export const Default = meta.story({
  play: async ({ canvas, screen, userEvent, expect, waitFor, loaded }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Zoom: 100%' }));
    await userEvent.click(await screen.findByRole('button', { name: /Zoom in/ }));
    await waitFor(() =>
      expect(loaded.manager.router.state.location.search.globals).toEqual({ zoom: 1.1 }),
    );
    const field = screen.getByRole('textbox', { name: 'Zoom percentage' });
    await userEvent.clear(field);
    await userEvent.type(field, '150{Enter}');
    expect(canvas.getByRole('button', { name: 'Zoom: 150%' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: /^100%/ }));
    await waitFor(() =>
      expect(loaded.manager.router.state.location.search.globals).toBeUndefined(),
    );
  },
});

/** On the button itself the arrows go by 1%, with shift by 10%, as on Storybook's. */
export const WithTheKeyboard = meta.story({
  play: async ({ canvas, userEvent, expect }) => {
    canvas.getByRole('button', { name: 'Zoom: 100%' }).focus();
    await userEvent.keyboard('{ArrowUp}{ArrowUp}{Shift>}{ArrowUp}{/Shift}');
    expect(canvas.getByRole('button', { name: 'Zoom: 112%' })).toBeVisible();
  },
});

/** A page opened at another zoom: the button says it, lit. */
export const Zoomed = meta.story({
  parameters: inManager({ url: at('/', { globals: { zoom: 0.5 } }) }),
  play: async ({ canvas, userEvent, screen, expect }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Zoom: 50%' }));
    expect(await screen.findByRole('button', { name: /Reset zoom/ })).toBeVisible();
  },
});
