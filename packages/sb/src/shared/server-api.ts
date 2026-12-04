// What a server data function can ask Storybook for. It is passed to every loader as `context`.
import type { Prop } from 'component-meta';

import type { Block } from '../../plugin/markdown.ts';
import type { DocsEntry, Entry, StoryEntry, StoryIndex } from '../../plugin/story-index.ts';

export type { Block, DocsEntry, Entry, Prop, StoryEntry, StoryIndex };
export type { Inline } from '../../plugin/markdown.ts';
export type { Opaque } from '../../plugin/story-index.ts';

export type ServerApi = {
  index(): Promise<StoryIndex>;
  /** The props of a component, from React component meta. Runs TypeScript, so only on the server. */
  props(component: NonNullable<StoryEntry['component']>): Promise<Prop[]>;
  /** The doc comment on the component's declaration. */
  description(component: NonNullable<StoryEntry['component']>): string;
  /** How tall a story is at the width of a docs page, if a browser has measured it before. */
  height(storyId: string): number | undefined;
  /** The manager path of a page: a story opens with the first panel, a docs page on its own. */
  href(id: string): Promise<string>;
};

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
export type AddonDefinition = { routes: RouteDefinition[] };
