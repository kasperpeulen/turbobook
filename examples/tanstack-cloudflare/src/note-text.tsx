/** What a note says. */
export function NoteText({ body }: { body: string }) {
  return <p>{body || 'Nothing is written here yet.'}</p>;
}
