// What a server data function can ask Storybook for. It is passed to every loader as `context`.
import type { Declared } from '../../plugin/declared.ts';
import type { Block } from '../../plugin/markdown.ts';
import type { DocsEntry, Entry, StoryEntry, StoryIndex } from '../../plugin/story-index.ts';
import type { ChangeKey, Sb, Story, Tool } from './contracts.ts';

export type { Block, Declared, DocsEntry, Entry, StoryEntry, StoryIndex };
export type { Inline } from '../../plugin/markdown.ts';
export type { Prop } from './contracts.ts';

/**
 * The contracts' `Sb`, as far as it is built. The index is still a map with the sidebar's rows next
 * to it, and `href` is still here. A story comes without merged argTypes: the Controls addon makes
 * its rows from the story's prepared report and the component's meta. `stale`, `report` and
 * `collect` are not there: nothing calls them yet.
 */
export type ServerApi = Omit<Sb, 'index' | 'story' | 'stale' | 'report' | 'collect'> & {
  index(): Promise<StoryIndex>;
  story(id: string): Promise<(Omit<Story, 'argTypes'> & StoryEntry) | undefined>;
  /**
   * What is declared in Node: the toolbar's tools and the globals a story starts with. It depends
   * on no run and on no change key: it changes when the server starts again.
   */
  declared(): Promise<Declared>;
  /** The manager path of a page: a story opens with the first panel, a docs page on its own. */
  href(id: string): Promise<string>;
};

/** The keys of the change signal an answer was computed from, each at the version it had then. */
export type Keys = Partial<Record<ChangeKey, number>>;
/**
 * What the dev server says with every answer: which server made it (the epoch of its change
 * signal) and from which keys. It is in the page next to what it rendered, and next to a loader's
 * data in this header, as percent-encoded JSON. A static build has no signal, so neither.
 */
export type Live = { epoch: string; keys: Keys };
export const LIVE_HEADER = 'x-sb-live';

export type LoaderArgs = {
  params: Record<string, string | undefined>;
  request: Request;
  /** The route pattern the request matched, as written: `/story/:storyId/controls`. */
  pattern: string;
  context: ServerApi;
};

/** A route as an addon declares it: a component module and, optionally, a server data module. */
export type RouteDefinition = {
  id: string;
  /** `root` for a page of its own, `story` for a panel under the canvas. */
  parent?: string;
  path?: string;
  index?: boolean;
  /** The label of a panel's tab. */
  title?: string;
  component?: string;
  loader?: string;
};
/** An addon's `addon.ts`: its pages and panels, and its tools for the toolbar (the contract's `Tool`). */
export type AddonDefinition = { routes?: RouteDefinition[]; tools?: Tool[] };
