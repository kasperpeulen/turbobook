import { api, read, useParams, useSuspenseQuery, type LoaderArgs } from 'turbobook/manager';

import type server from './api.ts';
import { StoryControls } from './story.tsx';

/** The rows of a story, as the server worked them out. The loader and the panel ask for them with these words. */
const controls = (storyId: string) =>
  read(api<typeof server>().controls[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) =>
  context.queryClient.fetchQuery(controls(params.storyId));

/** The Controls panel: the controls of the story that is open. */
export default function ControlsPanel() {
  const { storyId } = useParams();
  const { data } = useSuspenseQuery(controls(storyId));
  // Another story starts with every section open again.
  return <StoryControls key={storyId} storyId={storyId} data={data} />;
}
