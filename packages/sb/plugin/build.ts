import type { ResolvedConfig, ViteBuilder } from 'vite';

import type { Route } from './routes.ts';

type Options = { config: ResolvedConfig; routes: () => Promise<Route[]>; stories: string[]; basename: string; outDir: string; pkgDir: string };

export async function buildStorybook(_builder: ViteBuilder, _options: Options) {
  throw new Error('The static build is not written yet.');
}
