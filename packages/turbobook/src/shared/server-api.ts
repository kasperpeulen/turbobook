// What an endpoint can ask Storybook for: it is `c.var.turbobook` in every route of the API.
import type { Declared } from '../../plugin/declared.ts';
import type { Block } from '../../plugin/markdown.ts';
import type { DocsEntry, Entry, StoryEntry, StoryIndex } from '../../plugin/story-index.ts';
import type { Turbobook, Story } from './contracts.ts';

export type { Block, Declared, DocsEntry, Entry, StoryEntry, StoryIndex };
export type { Inline } from '../../plugin/markdown.ts';
export type { Prop } from './contracts.ts';

/**
 * The contracts' `Turbobook`, as far as it is built. The index is still a map with the sidebar's rows next
 * to it. A story comes without merged argTypes: the Controls addon makes its rows from the story's
 * prepared report and the component's meta. `report` and `collect` are not there: nothing calls
 * them yet.
 */
export type ServerApi = Omit<Turbobook, 'index' | 'story' | 'report' | 'collect'> & {
  index(): Promise<StoryIndex>;
  story(id: string): Promise<(Omit<Story, 'argTypes'> & StoryEntry) | undefined>;
  /**
   * What is declared in Node: the toolbar's tools and the globals a story starts with. It depends
   * on no run and on no change key: it changes when the server starts again.
   */
  declared(): Promise<Declared>;
};
