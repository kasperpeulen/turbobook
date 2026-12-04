import preview from '../../../.turbobook/preview.tsx';

import { inManager } from '../../../.turbobook/in-manager.tsx';
import About from '../routes/about.tsx';
import Shortcuts from '../routes/shortcuts.tsx';
import { shortcuts } from '../shortcuts.ts';
import { SettingsPage } from './settings-page.tsx';

const meta = preview.meta({
  title: 'Shell/Settings Page',
  component: SettingsPage,
  parameters: { layout: 'fullscreen', ...inManager({ url: '/settings/about' }) },
  decorators: [(Story) => <div className="flex h-[640px] flex-col">{Story()}</div>],
  args: { title: 'About', children: <p className="p-5">What a settings page shows.</p> },
});

/** The frame of a settings page: its tabs, and the way back. Without a page it was opened from, that is the first page. */
export const Frame = meta.story({
  play: async ({ canvas, userEvent, expect, loaded }) => {
    const { history } = loaded.manager.router;
    expect(canvas.getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page');
    await userEvent.click(canvas.getByRole('link', { name: 'Keyboard shortcuts' }));
    expect(history.location.pathname).toBe('/settings/shortcuts');
    await userEvent.click(canvas.getByRole('link', { name: 'Close settings page' }));
    expect(history.location.pathname).toBe('/');
  },
});

export const AboutPage = meta.story({ render: () => <About /> });

/** Every shortcut, read from the table the key listener uses. */
export const ShortcutsPage = meta.story({
  parameters: inManager({ url: '/settings/shortcuts' }),
  render: () => <Shortcuts />,
  play: ({ canvas, expect }) => {
    // A row for each, under the row of the headings.
    expect(canvas.getAllByRole('row')).toHaveLength(Object.keys(shortcuts).length + 1);
  },
});
