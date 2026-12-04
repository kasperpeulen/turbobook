// What an endpoint can ask Turbobook for: it is `c.var.turbobook` in every route of the API.
import type { Declared } from '../../plugin/declared.ts';
import type { DocsEntry, Entry, StoryEntry, StoryIndex } from '../../plugin/story-index.ts';
import type { Turbobook, Story } from './contracts.ts';

export type { Declared, DocsEntry, Entry, StoryEntry, StoryIndex };
export type { BlockProp, DocsPart, ImportRef, Prop } from './contracts.ts';

/**
 * The contracts' `Turbobook`, as far as it is built. The index is still a map with the sidebar's rows next
 * to it. A story comes without merged argTypes: the Controls panel makes its rows from the story's
 * prepared report and the component's meta. `report` and `collect` are not there: nothing calls
 * them yet.
 */
export type ServerApi = Omit<Turbobook, 'index' | 'story' | 'report' | 'collect'> & {
  index(): Promise<StoryIndex>;
  /** Markdown as the HTML it stands for, made the way the prose of a docs page is. It is here because the server has the compiler, and an endpoint is linked without one. */
  markdown(text: string): Promise<string>;
  /** Code as coloured HTML, made the way the code of a docs page is. `lang` is a language's name: `tsx` when there is none. */
  highlight(code: string, lang?: string): Promise<string>;
  /** A text file of the project, as it is on disk now. */
  text(file: string): Promise<string>;
  story(id: string): Promise<(Omit<Story, 'argTypes'> & StoryEntry) | undefined>;
  /**
   * What is declared in Node: the toolbar's tools and the globals a story starts with. It depends
   * on no run and on no change key: it changes when the server starts again.
   */
  declared(): Promise<Declared>;
};
