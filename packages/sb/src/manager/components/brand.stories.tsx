import preview from '#storybook';
import { CogIcon } from '@storybook/icons';

import { Brand, Logo } from './brand.tsx';
import { Tool } from './tool.tsx';

const meta = preview.meta({
  title: 'Manager/Brand',
  component: Brand,
  decorators: [(Story) => <div className="bg-sidebar w-[300px]">{Story()}</div>],
});

/** The top of the sidebar. The logo leads to the first page. */
export const Default = meta.story({
  play: async ({ canvas, userEvent, expect, loaded }) => {
    loaded.manager.router.history.push('/settings/about');
    await userEvent.click(canvas.getByRole('link', { name: 'Storybook' }));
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
export const JustTheLogo = meta.story({ render: () => <Logo className="h-12" /> });
