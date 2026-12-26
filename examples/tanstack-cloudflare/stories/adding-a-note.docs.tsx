import preview from '../.turbobook/preview.ts';
import * as Notes from './notes.stories.ts';

/**
 * # Adding a note
 *
 * The form on the page of all notes calls a server function, which writes to
 * the database and sends the browser to the new note. There is no API in between.
 *
 * @story {@link WhoCallsWhom}
 *
 * | Where | File | What it does |
 * | --- | --- | --- |
 * | The browser | `src/routes/index.tsx` | Calls `addNote`, and shows what it says is wrong |
 * | The Worker | `src/notes.functions.ts` | Checks the title, writes the note, redirects |
 * | D1 | `migrations/0001_notes.sql` | Has one table, `notes` |
 *
 * This is the app itself, with the Worker and the database in this tab. Add a note:
 *
 * @canvas {@link TryIt}
 *
 * A form without a title is a story too: {@link Notes.WithoutATitle}.
 */
const meta = preview.meta({ title: 'How it works/Adding a note' });

export const TryIt = meta.story({ args: { url: '/' } });

const Box = ({ children }: { children: string }) => (
  <span style={{ padding: '8px 12px', border: '1px solid', borderRadius: 6 }}>{children}</span>
);

export const WhoCallsWhom = meta.story({
  render: () => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
      <Box>The form</Box> addNote(title) →<Box>The Worker</Box> insert →<Box>D1</Box>
    </div>
  ),
});
