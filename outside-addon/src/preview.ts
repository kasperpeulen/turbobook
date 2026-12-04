// The preview entry: once a story has run, it counts the elements the story put on the page and
// reports that. `turbobook/preview` is the project's own copy, though nothing is installed here.
import { channel, definePreviewAddon, type StoryContext } from 'turbobook/preview';

import { fileElements } from './report.ts';

const afterEach = ({ canvasElement }: StoryContext) =>
  channel.report(fileElements, { count: canvasElement.querySelectorAll('*').length });

export default () => definePreviewAddon({ afterEach });
