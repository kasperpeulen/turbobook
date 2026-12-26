import { createFileRoute, Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';

import { addNote, getNotes } from '../notes.functions.ts';

export const Route = createFileRoute('/')({ loader: () => getNotes(), component: Notes });

function Notes() {
  const notes = Route.useLoaderData();
  const add = useServerFn(addNote);
  const [error, setError] = useState('');
  return (
    <>
      <h1>Notes</h1>
      {notes.length === 0 && <p>There are no notes yet.</p>}
      <ul>
        {notes.map(({ id, title }) => (
          <li key={id}>
            <Link to="/notes/$id" params={{ id: String(id) }}>
              {title}
            </Link>
          </li>
        ))}
      </ul>
      <form
        action={async (form) => {
          setError('');
          await add({ data: form.get('title') as string }).catch((reason: Error) =>
            setError(reason.message),
          );
        }}
      >
        <label>
          Title <input name="title" />
        </label>
        <button type="submit">Add a note</button>
        {error && <p role="alert">{error}</p>}
      </form>
    </>
  );
}
