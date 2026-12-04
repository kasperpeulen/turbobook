import preview from '../../../../.turbobook/preview.tsx';
import { toggle } from '../../layout.ts';
import { useShortcuts } from '../../shortcuts.ts';
import { SettingsMenu } from './settings-menu.tsx';

const meta = preview.meta({
  title: 'Sidebar/Settings Menu',
  component: SettingsMenu,
  decorators: [(Story) => <div className="min-h-80">{Story()}</div>],
  args: {
    settings: (page) => ({ to: `/settings/${page}`, search: {} }),
    from: '/story/example-button--primary',
  },
});

/** The settings pages, and the sidebar's commands with their shortcuts. A page is a link, and remembers where it was opened from. */
export const Default = meta.story({
  play: async ({ canvas, screen, userEvent, expect, loaded }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Settings' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Keyboard shortcuts/ }));
    const { location } = loaded.manager.router.history;
    expect(location.pathname).toBe('/settings/shortcuts');
    expect(location.state.from).toBe('/story/example-button--primary');
  },
});

export const Open = meta.story({
  play: async ({ canvas, screen, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Settings' }));
    await screen.findByRole('menu');
  },
});

/** A command runs what the component that owns it supplied: here a stand-in for the sidebar. */
export const ACommand = meta.story({
  decorators: [
    (Story) => {
      useShortcuts({ collapseAll: () => void (document.title = 'collapsed') });
      return Story();
    },
  ],
  play: async ({ canvas, screen, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Settings' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Collapse all/ }));
    expect(document.title).toBe('collapsed');
  },
});

/** The sidebar, the toolbar and the panel can be shown and hidden here too, as with their shortcuts. A check says which are shown. */
export const ShowAndHide = meta.story({
  decorators: [
    (Story) => {
      useShortcuts({ toolbar: () => toggle('toolbar') });
      return Story();
    },
  ],
  play: async ({ canvas, screen, userEvent, expect, waitFor }) => {
    const open = async () => {
      // A press on an item closes the menu. It is opened again once it is gone.
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
      await userEvent.click(canvas.getByRole('button', { name: 'Settings' }));
      return screen.findByRole('menuitemcheckbox', { name: /Show toolbar/ });
    };
    expect(await open()).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: /Show toolbar/ }));
    expect(document.documentElement).toHaveAttribute('data-toolbar', 'hidden');
    expect(await open()).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: /Show toolbar/ }));
    await waitFor(() => expect(document.documentElement).not.toHaveAttribute('data-toolbar'));
  },
});
