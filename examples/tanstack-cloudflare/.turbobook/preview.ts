import { definePreview } from '@turbobook/tanstack-cloudflare';

export default definePreview({
  // Who is logged in, on every page: a menu in the toolbar.
  globalTypes: {
    viewer: {
      description: 'Who is logged in',
      toolbar: {
        title: 'Viewer',
        icon: 'user',
        dynamicTitle: true,
        items: [
          { value: 'nobody', title: 'Nobody' },
          { value: 'Ada', title: 'Ada' },
        ],
      },
    },
  },
  initialGlobals: { viewer: 'nobody' },
  render: ({ url }, { globals }) => ({
    url,
    ...(globals.viewer !== 'nobody' && { headers: { cookie: `viewer=${globals.viewer}` } }),
  }),
});
