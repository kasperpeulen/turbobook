import type { DocsEntry, Entry, StoryEntry, StoryIndex } from '../../plugin/story-index.ts';
// What an endpoint can ask Turbobook for: it is `c.var.turbobook` in every route of the API.
import type { CodeElement } from './code-element.ts';
import type { Prop, Turbobook, Story } from './contracts.ts';
import type { Subcomponent } from './subcomponents.ts';

export type { DocsEntry, Entry, StoryEntry, StoryIndex };
export type { BlockProp, DocsPart, ImportRef, Prop } from './contracts.ts';

/**
 * How a story is written, to show next to it. `text` is the code and `html` that coloured.
 * `edit` says the code is how the story is drawn, as one expression, and can be edited: a piece of
 * JSX, or a function that draws the story. The renderer writes it from the story's file, with the
 * story's args in it, the project's formatter lays it out, and nothing runs for it. Nothing else of a story is shown or edited there:
 * its args have their controls, and its play function is its test.
 * Without `edit` the code is the story as it stands in its file, for a renderer that writes no
 * code of a story, and is only shown.
 */
export type StoryCode = {
  text: string;
  html: string;
  edit?: 'jsx' | 'function';
  /**
   * Of code that takes no args, JSX or a function: the element the story's controls are of until
   * a caret is in another, which is the first one that is the story's component (`shared/code-element.ts`).
   */
  element?: CodeElement;
  /**
   * How the story's meta says its component is put together of others (`subcomponents`), for code
   * that has controls of its elements: what an element can hold is offered with its controls.
   */
  subcomponents?: Subcomponent;
  /** The same code written narrower, when that reads differently: for where the code as it is has no room (a phone, a panel at the side). */
  narrow?: { text: string; html: string };
};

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
   * The components the code of a story can draw, each with its props: what the story's file imports
   * from the project's own files under a name JSX reads as a component. It is what an editor of
   * the code offers while someone types.
   */
  tags(story: StoryEntry): Promise<Record<string, Prop[]>>;
  /** A story's code, to show next to it: how it is drawn, or the story as it is written when the renderer writes no such code. Nothing for a story without code of its own (a story of a docs page's own JSX). */
  code(story: StoryEntry): Promise<StoryCode | undefined>;
};
