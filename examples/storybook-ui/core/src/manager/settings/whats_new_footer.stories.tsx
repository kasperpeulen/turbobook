import preview from '../../../../.turbobook/preview.tsx';

import { WhatsNewFooter } from './whats_new.tsx';

const meta = preview.meta({
  component: WhatsNewFooter,
});

export const Default = meta.story({
  args: {
    isNotificationsEnabled: false,
    copyContent: 'https://storybook.js.org/blog',
  },
  parameters: {
    design: {
      type: 'figma',
      url: 'https://www.figma.com/file/ur4kydUbRqdDyfoZWzdiIw/Storybook-app?type=design&node-id=9562-117308&mode=design&t=dJUhQrYPI3PCqPg2-4',
    },
  },
});
