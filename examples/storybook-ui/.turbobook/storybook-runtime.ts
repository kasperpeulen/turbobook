// These components are Storybook's own, and some of their story files talk to Storybook's runtime
// when they are imported (one registers a service on the addons channel). So the page gets what
// Storybook's own page sets up before it imports a story file (its builder's `vite-app.js` and
// `setup-addons.js`): the addons channel.
import { createBrowserChannel } from 'storybook/internal/channels';
import { addons } from 'storybook/preview-api';

const channel = createBrowserChannel({ page: 'preview' });
addons.setChannel(channel);
Object.assign(window, { __STORYBOOK_ADDONS_CHANNEL__: channel });
