import preview from '../../.turbobook/preview';

import { fn } from 'turbobook/test';

import { Header } from './Header';

const meta = preview.meta({
  title: 'Example/Header',
  component: Header,
  // No `autodocs`: this component's docs page is written, in Header.mdx.
  parameters: {
    layout: 'fullscreen',
    // What <Subtitle /> shows on its docs page.
    docs: { subtitle: 'The bar at the top of every page of the app' },
  },
  args: {
    onLogin: fn(),
    onLogout: fn(),
    onCreateAccount: fn(),
  },
});

export const LoggedIn = meta.story({
  args: {
    user: {
      name: 'Jane Doe',
    },
  },
});

export const LoggedOut = meta.story();
