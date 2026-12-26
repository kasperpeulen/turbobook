import preview from '../.turbobook/components.ts';
import { NoteText } from '../src/note-text.tsx';

const meta = preview.meta({ component: NoteText, args: { body: 'Bread and tulips.' } });

export const Written = meta.story();
export const Blank = meta.story({ args: { body: '' } });
