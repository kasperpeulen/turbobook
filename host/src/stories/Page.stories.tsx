import preview from '../../.turbobook/preview';
import { Page } from './Page';

const meta = preview.meta({
  title: 'Example/Page',
  component: Page,
  parameters: {
    layout: 'fullscreen',
  },
});

export const LoggedOut = meta.story();

// The story does something on its own: the play function clicks "Log in".
export const LoggedIn = meta.story({
  play: async ({ canvasElement }) => {
    const button = [...canvasElement.querySelectorAll('button')].find((b) =>
      /log in/i.test(b.textContent ?? ''),
    );
    button?.click();
  },
});
