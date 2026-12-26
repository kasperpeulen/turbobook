import { notFound, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { env } from 'cloudflare:workers';

export type Note = { id: number; title: string; body: string };

export const getNotes = createServerFn().handler(
  async () => (await env.DB.prepare('select * from notes order by id').all<Note>()).results,
);

export const getNote = createServerFn()
  .validator((id: string) => Number(id))
  .handler(async ({ data: id }) => {
    const note = await env.DB.prepare('select * from notes where id = ?').bind(id).first<Note>();
    if (!note) throw notFound();
    return note;
  });

export const addNote = createServerFn({ method: 'POST' })
  .validator((title: string) => title.trim())
  .handler(async ({ data: title }) => {
    if (!title) throw new Error('A note needs a title.');
    const note = await env.DB.prepare('insert into notes (title) values (?) returning *')
      .bind(title)
      .first<Note>();
    throw redirect({ to: '/notes/$id', params: { id: String(note!.id) } });
  });
