import preview from '../../../../.turbobook/preview.tsx';

import { ROWS } from '../../../../.turbobook/fixtures.ts';
import { at, inManager } from '../../../../.turbobook/in-manager.tsx';
import { TagFilter } from './tag-filter.tsx';

const meta = preview.meta({
  title: 'Sidebar/Tag Filter',
  component: TagFilter,
  // The menu opens under the button, and is wider than it.
  decorators: [(Story) => <div className="min-h-72 pl-32">{Story()}</div>],
  args: { rows: ROWS },
});

/** The two kinds of page Turbobook knows, then every tag somebody wrote, each with how many pages have it. What is chosen is in the URL. */
export const Default = meta.story({
  play: async ({ canvas, screen, userEvent, expect, waitFor, loaded }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tag filters' }));
    const play = await screen.findByRole('menuitemcheckbox', { name: /Play/ });
    expect(play).toHaveTextContent('4');
    await userEvent.click(play);
    await waitFor(() => expect(loaded.manager.router.state.location.search.tags).toBe('play-fn'));
    // The menu stays open, so more than one can be chosen.
    expect(screen.getByRole('menuitemcheckbox', { name: /Play/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('menuitem', { name: 'Show everything' })).toBeInTheDocument();
  },
});

/** A filter that is on lights the button. */
export const WithAChoice = meta.story({
  parameters: inManager({ url: at('/', { tags: 'play-fn,experimental' }) }),
  play: async ({ canvas, screen, userEvent, expect, waitFor, loaded }) => {
    const button = canvas.getByRole('button', { name: 'Tag filters' });
    expect(button).toHaveAttribute('data-active', 'true');
    await userEvent.click(button);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Show everything' }));
    await waitFor(() => expect(loaded.manager.router.state.location.search.tags).toBeUndefined());
  },
});

/** A project in which nobody wrote a tag. */
export const OnlyTheBuiltInTags = meta.story({
  args: { rows: ROWS.map(([id, name, type, depth]) => [id, name, type, depth]) },
  play: async ({ canvas, screen, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tag filters' }));
    await screen.findByRole('menu');
  },
});
