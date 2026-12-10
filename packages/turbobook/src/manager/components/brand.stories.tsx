import { CogIcon } from '@storybook/icons';

import { inManager } from '../../../.turbobook/in-manager.tsx';
import preview from '../../../.turbobook/preview.tsx';
import { Brand, Logo, Mark } from './brand.tsx';
import { Tool } from './tool.tsx';

/** A logo as a project's own file would be: shapes only, so it looks the same on every machine. */
const ACME = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 32"><rect width="32" height="32" rx="8" fill="#0d9488"/><rect x="40" y="9" width="72" height="14" rx="7" fill="#134e4a"/></svg>')}`;

const meta = preview.meta({
  title: 'Shell/Brand',
  component: Brand,
  decorators: [(Story) => <div className="bg-sidebar w-[300px]">{Story()}</div>],
});

/** The top of the sidebar. The logo leads to the first page. */
export const Default = meta.story({
  play: async ({ canvas, userEvent, expect, loaded }) => {
    loaded.manager.router.history.push('/settings/about');
    await userEvent.click(canvas.getByRole('link', { name: 'Turbobook' }));
    expect(loaded.manager.router.history.location.pathname).toBe('/');
  },
});

/**
 * A project's brand, from its manager file: `defineManager({ brand: { title: 'Acme UI', url } })`.
 * A title alone is drawn as text, as Storybook draws one; a link elsewhere opens in a new tab.
 */
export const OfTheProject = meta.story({
  parameters: inManager({ brand: { title: 'Acme UI', url: 'https://example.com' } }),
  play: ({ canvas, expect }) => {
    const link = canvas.getByRole('link', { name: 'Acme UI' });
    expect(link).toHaveAttribute('href', 'https://example.com');
    expect(link).toHaveAttribute('target', '_blank');
  },
});

/** With an image, the image, whose text is the title. Without a `url` it leads to the first page, as Turbobook's does. */
export const WithAnImage = meta.story({
  parameters: inManager({ brand: { title: 'Acme UI', image: ACME } }),
  play: ({ canvas, expect }) => {
    expect(canvas.getByRole('img', { name: 'Acme UI' })).toHaveAttribute('src', ACME);
    expect(canvas.getByRole('link')).toHaveAttribute('href', '/');
  },
});

export const WithAButton = meta.story({
  args: {
    children: (
      <Tool label="Settings">
        <button type="button">
          <CogIcon />
        </button>
      </Tool>
    ),
  },
});

/** The logo alone, as the About page shows it. Its name takes the colour of the text around it. */
export const JustTheLogo = meta.story({ render: () => <Logo size={48} /> });

/** The mark alone, as the tab's icon is drawn. It is as high as what it stands in. */
export const JustTheMark = meta.story({
  render: () => (
    <div className="h-12">
      <Mark />
    </div>
  ),
});
