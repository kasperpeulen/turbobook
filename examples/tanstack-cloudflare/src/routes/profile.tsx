import { createFileRoute, redirect } from '@tanstack/react-router';

import { getViewer } from '../viewer.functions.ts';

export const Route = createFileRoute('/profile')({
  loader: async () => {
    const viewer = await getViewer();
    if (!viewer) throw redirect({ to: '/' });
    return viewer;
  },
  component: Profile,
});

function Profile() {
  return <h1>Hello, {Route.useLoaderData()}</h1>;
}
