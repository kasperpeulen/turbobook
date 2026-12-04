// The same project with its Vitest projects listed by hand: the unit tests and the stories.
import { mergeConfig } from 'vite';
import { storiesProject } from 'turbobook/vitest';

import config from './vite.config.ts';

export default mergeConfig(config, {
  test: { projects: [{ extends: true, test: { name: 'unit', include: ['src/**/*.test.ts'] } }, await storiesProject()] },
});
