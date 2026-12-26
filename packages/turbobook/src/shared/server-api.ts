// What an endpoint can ask Turbobook for: it is `c.var.turbobook` in every route of the API.
import type { DocsEntry, Entry, StoryEntry, StoryIndex } from '../../plugin/story-index.ts';
import type { Turbobook, Story } from './contracts.ts';

export type { DocsEntry, Entry, StoryEntry, StoryIndex };
export type { BlockProp, DocsPart, ImportRef, Prop } from './contracts.ts';

/**
 * The contracts' `Turbobook`, as far as it is built. The index is still a map with the sidebar's rows next
 * to it. A story comes without merged argTypes: the Controls panel makes its rows from the story's
 * prepared report and the component's meta. `report` is not there: nothing calls it yet.
 */
export type ServerApi = Omit<Turbobook, 'index' | 'story' | 'report'> & {
  /** Where Turbobook is served, without a trailing slash: what a link to one of its pages starts with. */
  base: string;
  index(): Promise<StoryIndex>;
  /** Markdown as the HTML it stands for, made the way the prose of a docs page is. It is here because the server has the compiler, and an endpoint is linked without one. */
  markdown(text: string): Promise<string>;
  /** Code as coloured HTML, made the way the code of a docs page is. `lang` is a language's name: `tsx` when there is none. */
  highlight(code: string, lang?: string): Promise<string>;
  /** A text file of the project, as it is on disk now. */
  text(file: string): Promise<string>;
  story(id: string): Promise<(Omit<Story, 'argTypes'> & StoryEntry) | undefined>;
};
