// What the preview entry says and the endpoint reads: both import this one definition.
import { defineReport } from 'turbobook/contracts';

/** How many elements the story put on its page. */
export const fileElements = defineReport<{ count: number }>('file/elements');
