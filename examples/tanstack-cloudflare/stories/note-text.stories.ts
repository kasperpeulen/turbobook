import preview from '../.turbobook/components.ts';
import { NoteText } from '../src/note-text.tsx';

const meta = preview.meta({ component: NoteText, args: { body: 'Bread and tulips.' } });

export const Written = meta.story({
  // The app's stylesheet, which the preview file imports.
  play: ({ expect }) => {
    expect(getComputedStyle(document.body).maxWidth).toBe('640px');
  },
});
export const Blank = meta.story({ args: { body: '' } });
