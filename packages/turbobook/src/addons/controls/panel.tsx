import {
  api,
  read,
  TabBadge,
  useParams,
  useSuspenseQuery,
  type LoaderArgs,
} from 'turbobook/manager';

import type server from './api.ts';
import { StoryControls } from './story.tsx';

/** The rows of a story, as the server worked them out. The loader and the panel ask for them with these words. */
const controls = (storyId: string) =>
  read(api<typeof server>().controls[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) =>
  context.queryClient.query(controls(params.storyId));

/** The Controls panel: the controls of the story that is open. */
export default function ControlsPanel() {
  const { storyId } = useParams();
  const { data } = useSuspenseQuery(controls(storyId));
  // Another story starts with every section open again.
  return <StoryControls key={storyId} storyId={storyId} data={data} />;
}

/** The tab says how many controls the story has, as Storybook's does: the rows that can be changed. */
export function ControlsBadge() {
  const { storyId } = useParams();
  const { data } = useSuspenseQuery(controls(storyId));
  const count = data.rows.filter((row) => row.control).length;
  return <TabBadge count={count || undefined} label={count ? `${count} controls` : undefined} />;
}
