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
  // A story file is often broken while it is being edited. Until every file can be read again the
  // index stays as it last was: the sidebar keeps working, and the story's own page says what is
  // wrong. With no earlier index there is nothing to keep, and the error is the answer.
  let lastIndex: StoryIndex | undefined;
  const readIndex = () =>
    buildIndex(root, stories, resolve, parsed).then(
      (read) => (lastIndex = read),
      (error) => {
        if (!lastIndex) throw error;
        console.warn(`Storybook: the story index stays as it was. ${error?.message ?? error}`);
        return lastIndex;
      },
    );

  const api: ServerApi = {
    index: () => (index ??= readIndex()),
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
