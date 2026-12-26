import { env } from 'cloudflare:workers';

import preview from '../.turbobook/preview.ts';

const meta = preview.meta({ title: 'Notes' });

/** The notes a story starts with: in the database of the Worker, which is in this tab. */
const write = async (...notes: [title: string, body: string][]) => {
  const insert = env.DB.prepare('insert into notes (title, body) values (?, ?)');
  await env.DB.batch(notes.map((note) => insert.bind(...note)));
};

export const Empty = meta.story({
  args: { url: '/' },
  play: ({ canvas, expect }) => {
    expect(canvas.getByText('There are no notes yet.')).toBeVisible();
  },
});

export const AFewNotes = meta.story({
  args: { url: '/' },
  beforeEach: () => write(['Groceries', 'Bread and tulips.'], ['Ideas', '']),
  play: async ({ canvas, expect, userEvent }) => {
    // A link of the app's router, and the loader of the next page on the Worker.
    await userEvent.click(canvas.getByRole('link', { name: 'Groceries' }));
    expect(await canvas.findByText('Bread and tulips.')).toBeVisible();
  },
});

export const OneNote = meta.story({
  args: { url: '/notes/1' },
  beforeEach: () => write(['Groceries', 'Bread and tulips.']),
});

export const AddsANote = meta.story({
  args: { url: '/' },
  play: async ({ canvas, expect, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Title'), 'Water the plants');
    await userEvent.click(canvas.getByRole('button', { name: 'Add a note' }));
    // The server function redirects to the new note.
    await canvas.findByRole('heading', { name: 'Water the plants' });
    expect(await env.DB.prepare('select title from notes').first('title')).toBe('Water the plants');
  },
});

export const OpenedByThePlayFunction = meta.story({
  args: { url: '/' },
  play: async ({ mount, expect }) => {
    await write(['Ideas', '']);
    const canvas = await mount();
    expect(canvas.getByRole('link', { name: 'Ideas' })).toBeVisible();
  },
});

export const WithoutATitle = meta.story({
  args: { url: '/' },
  play: async ({ canvas, expect, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add a note' }));
    expect(await canvas.findByRole('alert')).toHaveTextContent('A note needs a title.');
  },
});

export const LeavesWithoutTheRouter = meta.story({
  args: { url: '/notes/1' },
  beforeEach: () => write(['Groceries', 'Bread and tulips.']),
  play: async ({ canvas, expect }) => {
    // The browser loads the next page, which has a `<body>` of its own.
    const { findByRole, getByRole } = canvas;
    location.assign('/');
    expect(await findByRole('link', { name: 'Groceries' })).toBeVisible();
    expect(getByRole('heading', { name: 'Notes' })).toBeVisible();
  },
});

export const NotFound = meta.story({
  args: { url: '/notes/404' },
  play: ({ canvas, expect }) => {
    expect(canvas.getByRole('heading', { name: 'There is no such page' })).toBeVisible();
  },
});
