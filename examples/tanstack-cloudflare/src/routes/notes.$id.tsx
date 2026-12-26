import { createFileRoute } from '@tanstack/react-router';

import { NoteText } from '../note-text.tsx';
import { getNote } from '../notes.functions.ts';

export const Route = createFileRoute('/notes/$id')({
  loader: ({ params }) => getNote({ data: params.id }),
  component: NotePage,
});

function NotePage() {
  const { title, body } = Route.useLoaderData();
  return (
    <article>
      <h1>{title}</h1>
      <NoteText body={body} />
    </article>
  );
}
