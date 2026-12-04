import { data } from 'react-router';

import type { LoaderArgs } from '../../shared/server-api.ts';

export async function loader({ params, context }: LoaderArgs) {
  const { entries } = await context.index();
  const story = entries.get(params.storyId!);
  if (story?.type !== 'story') throw data(`There is no story "${params.storyId}".`, { status: 404 });
  const { id, title, name, importPath, exportName, parameters } = story;
  return { story: { id, title, name, importPath, exportName, layout: parameters.layout as string | undefined } };
}

export type StoryData = Awaited<ReturnType<typeof loader>>;
