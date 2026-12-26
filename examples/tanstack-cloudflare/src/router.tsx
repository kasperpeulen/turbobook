import { createRouter } from '@tanstack/react-router';

import { routeTree } from './routeTree.gen.ts';

export const getRouter = () =>
  createRouter({
    routeTree,
    defaultNotFoundComponent: () => <h1>There is no such page</h1>,
  });

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
