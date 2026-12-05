// What an endpoint can ask Turbobook for: it is `c.var.turbobook` in every route of the API.
import type { Snippet } from '../../plugin/snippet.ts';
import type { DocsEntry, Entry, StoryEntry, StoryIndex } from '../../plugin/story-index.ts';
import type { Turbobook, Story } from './contracts.ts';

export type { DocsEntry, Entry, Snippet, StoryEntry, StoryIndex };
export type { BlockProp, DocsPart, ImportRef, Prop } from './contracts.ts';

/**
 * The contracts' `Turbobook`, as far as it is built. The index is still a map with the sidebar's rows next
 * to it. A story comes without merged argTypes: the Controls panel makes its rows from the story's
 * prepared report and the component's meta. `report` is not there: nothing calls it yet.
 */
export type ServerApi = Omit<Turbobook, 'index' | 'story' | 'report'> & {
  index(): Promise<StoryIndex>;
  /** Markdown as the HTML it stands for, made the way the prose of a docs page is. It is here because the server has the compiler, and an endpoint is linked without one. */
  markdown(text: string): Promise<string>;
  /** Code as coloured HTML, made the way the code of a docs page is. `lang` is a language's name: `tsx` when there is none. */
  highlight(code: string, lang?: string): Promise<string>;
  /** A text file of the project, as it is on disk now. */
  text(file: string): Promise<string>;
  story(id: string): Promise<(Omit<Story, 'argTypes'> & StoryEntry) | undefined>;
  /**
   * How a story is drawn, as one expression to show next to it and to edit: its JSX, or the
   * function when it takes its args. The renderer writes it from the story's file, with the story's
   * args in it, and nothing runs for it. Nothing when the renderer writes none.
   */
  snippet(story: StoryEntry): Promise<Snippet | undefined>;
};
