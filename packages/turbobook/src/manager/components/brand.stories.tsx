import { CogIcon } from '@storybook/icons';

import preview from '../../../.turbobook/preview.tsx';
import { Brand, Logo, Mark } from './brand.tsx';
import { Tool } from './tool.tsx';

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
