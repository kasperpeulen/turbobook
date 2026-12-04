// What loaders get as `context`: the story index and component meta, owned by the plugin.
import path from 'node:path';
import { getDescription, getProps, type Prop } from 'component-meta';

import type { ServerApi } from '../src/shared/server-api.ts';
import { createHeights } from './heights.ts';
import type { Route } from './routes.ts';
import { buildIndex, type Entry, type StoryIndex } from './story-index.ts';

type Options = {
  root: string;
  stories: string[];
  routes: () => Promise<Route[]>;
  resolve: (source: string, importer: string) => Promise<string | undefined>;
};

export function createServerApi({ root, stories, routes, resolve }: Options) {
  const heights = createHeights(root);
  const parsed = new Map<string, Promise<Entry[]>>();
  const props = new Map<string, Promise<Prop[]>>();
  let index: Promise<StoryIndex> | undefined;

  const api: ServerApi = {
    index: () => (index ??= buildIndex(root, stories, resolve, parsed)),
    props(component) {
      const key = `${component.file}#${component.exportName}`;
      if (!props.has(key)) props.set(key, getProps(component.file, component.exportName, path.join(root, '.storybook')));
      return props.get(key)!;
    },
    description: (component) => getDescription(component.file, component.exportName),
    height: heights.get,
    async href(id) {
      const entry = (await api.index()).entries.get(id);
      if (entry?.type === 'docs') return `/docs/${id}`;
      const [panel] = (await routes()).filter((route) => route.parent === 'story' && route.title);
      return `/story/${id}${panel ? `/${panel.path}` : ''}`;
    },
  };

  return {
    api,
    heights,
    isStoryFile: (file: string) => stories.some((pattern) => path.matchesGlob(path.relative(root, file), pattern)),
    /** A file changed. Whatever was read from it is read again on the next request. */
    invalidate(file: string) {
      parsed.delete(file);
      props.clear();
      index = undefined;
    },
  };
}
