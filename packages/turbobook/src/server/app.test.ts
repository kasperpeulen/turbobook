import { describe, expect, test } from 'vitest';

import type { ServerApi } from '../shared/server-api.ts';
import { createApi } from './api.ts';
import { createApp } from './app.ts';

const turbobook = () => ({}) as ServerApi;

describe('the API, in Node', () => {
  test('an addon answers under its own name', async () => {
    const app = createApp(
      [{ name: 'perf', app: createApi().get('/perf/budget', (c) => c.json({ budget: 16 })) }],
      turbobook,
    );
    expect(await (await app.request('/api/perf/budget.json')).json()).toEqual({ budget: 16 });
  });

  test('an address that does not start with the addon’s name stops it, so no two addons answer at one address', () => {
    expect(() =>
      createApp(
        [{ name: 'perf', app: createApi().get('/controls/:storyId', (c) => c.json({})) }],
        turbobook,
      ),
    ).toThrow(
      'The addon "perf" answers at "api/controls/:storyId". An addon\'s addresses start with its name: "api/perf/…".',
    );
  });
});
