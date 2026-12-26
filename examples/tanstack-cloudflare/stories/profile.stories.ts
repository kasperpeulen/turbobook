import preview from '../.turbobook/preview.ts';

const meta = preview.meta({ title: 'Profile', args: { url: '/profile' } });

/** Of whoever the toolbar says: nobody is sent to the notes, as in the app. */
export const Profile = meta.story();

export const OfAda = meta.story({
  globals: { viewer: 'Ada' },
  play: ({ canvas, expect }) => {
    expect(canvas.getByRole('heading', { name: 'Hello, Ada' })).toBeVisible();
  },
});
