import { ROWS, STATUSES } from '../../../../.turbobook/fixtures.ts';
import { at, inManager } from '../../../../.turbobook/in-manager.tsx';
import preview from '../../../../.turbobook/preview.tsx';
import { Filter } from './filter.tsx';

const meta = preview.meta({
  title: 'Sidebar/Filter',
  component: Filter,
  // The menu opens under the button, and is wider than it.
  decorators: [(Story) => <div className="min-h-72 pl-32">{Story()}</div>],
  args: { rows: ROWS, statuses: STATUSES },
});

/** What a run found (errors, warnings), the two kinds of page Turbobook knows, then every tag somebody wrote, each with how many pages have it. What is chosen is in the URL. */
export const Default = meta.story({
  play: async ({ canvas, screen, userEvent, expect, waitFor, loaded }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tag filters' }));
    const play = await screen.findByRole('menuitemcheckbox', { name: /Play/ });
    expect(play).toHaveTextContent('4');
    expect(screen.getByRole('menuitemcheckbox', { name: /Errors/ })).toHaveTextContent('1');
    await userEvent.click(play);
    await waitFor(() => expect(loaded.manager.router.state.location.search.tags).toBe('play-fn'));
    // The menu stays open, so more than one can be chosen.
    expect(screen.getByRole('menuitemcheckbox', { name: /Play/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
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

/** A filter by what a run found is in the URL too. */
export const ByStatus = meta.story({
  parameters: inManager({ url: at('/', { status: 'error' }) }),
  play: async ({ canvas, screen, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tag filters' }));
    expect(await screen.findByRole('menuitemcheckbox', { name: /Errors/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  },
});

/** A project in which nobody wrote a tag, before the browser has the full lists: nothing is counted yet. */
export const OnlyTheBuiltInTags = meta.story({
  args: { rows: undefined, statuses: undefined },
  play: async ({ canvas, screen, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tag filters' }));
    await screen.findByRole('menu');
  },
});

/** A tag can be left out instead: the button next to it, while the pointer or the keyboard is on its line. The URL says it as a story's tags do, `!play-fn`. */
export const LeaveOutATag = meta.story({
  play: async ({ canvas, screen, userEvent, expect, waitFor, loaded }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tag filters' }));
    // The button takes a press while its line is the one the pointer or the keyboard is on.
    (await screen.findByRole('menuitemcheckbox', { name: /Play/ })).focus();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Exclude Play' }));
    await waitFor(() => expect(loaded.manager.router.state.location.search.tags).toBe('!play-fn'));
    expect(screen.getByRole('menuitemcheckbox', { name: /Play \(excluded\)/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    screen.getByRole('menuitemcheckbox', { name: /Play \(excluded\)/ }).focus();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Include Play' }));
    await waitFor(() => expect(loaded.manager.router.state.location.search.tags).toBe('play-fn'));
  },
});

/** What is left out says so, and can be asked for again. */
export const Excluded = meta.story({
  parameters: inManager({ url: at('/', { tags: '!play-fn', status: '!error' }) }),
  play: async ({ canvas, screen, userEvent, expect, waitFor }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tag filters' }));
    expect(
      await screen.findByRole('menuitemcheckbox', { name: /Errors \(excluded\)/ }),
    ).toHaveAttribute('aria-checked', 'true');
    // The keyboard on the line of Play: its button shows.
    screen.getByRole('menuitemcheckbox', { name: /Play \(excluded\)/ }).focus();
    await waitFor(() =>
      expect(screen.getByRole('menuitem', { name: 'Include Play' })).toBeVisible(),
    );
  },
});
