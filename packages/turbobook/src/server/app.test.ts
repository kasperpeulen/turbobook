import { describe, expect, test } from 'vitest';

import type { ServerApi } from '../shared/server-api.ts';
import { createApi, describeRoute } from './api.ts';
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

describe('an address for a reader, and the catalog of tools', () => {
  /** An addon with one tool for a story: it says how its answer reads. */
  const perf = createApi().get(
    '/perf/:storyId',
    describeRoute({ summary: 'How long a story takes' }),
    (c) => {
      c.set('text', () => `# ${c.req.param('storyId')} takes 16 ms`);
      return c.json({ ms: 16 });
    },
  );
  /** And one that is not a tool, and says nothing of how it reads. */
  const raw = createApi().get('/raw/:storyId', (c) => c.json({ ms: 16 }));
  const app = () =>
    createApp(
      [
        { name: 'perf', app: perf },
        { name: 'raw', app: raw },
      ],
      () => ({ live: true }) as ServerApi,
    );

  test('an address answers as text at `.md`, and names the other tools for the same story', async () => {
    const response = await app().request('/api/perf/button--primary.md');
    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(await response.text()).toContain('# button--primary takes 16 ms');
    // `story/…` is a tool of the core with the same parameter; `raw/…` is not a tool.
    const text = await (await app().request('/api/perf/button--primary.md')).text();
    expect(text).toContain('Also for this story:\n- `story/button--primary`: ');
    expect(text).not.toContain('raw/');
  });

  test('an answer without a text of its own reads as its JSON, and the same address still answers JSON', async () => {
    expect(await (await app().request('/api/raw/x.md')).text()).toMatch(
      /^```json\n\{\n  "ms": 16\n\}\n```\n/,
    );
    expect(await (await app().request('/api/raw/x.json')).json()).toEqual({ ms: 16 });
    expect(
      await (await app().request('/api/raw/x', { headers: { accept: 'text/markdown' } })).text(),
    ).toContain('```json');
  });

  test('the catalog is OpenAPI, of the routes that have a summary, at their addresses', async () => {
    const { paths } = (await (await app().request('/api/openapi.json')).json()) as {
      paths: Record<string, Record<string, { summary: string }>>;
    };
    expect(paths['/api/perf/{storyId}.json'].get.summary).toBe('How long a story takes');
    expect(paths['/api/tests/run.json'].post.summary).toMatch(/^Run stories/);
    expect(Object.keys(paths).some((path) => path.includes('raw'))).toBe(false);
    expect(await (await app().request('/api/openapi.md')).text()).toContain(
      '- `perf/<storyId>`: How long a story takes',
    );
  });

  test('an error reads as its message', async () => {
    const response = await app().request('/api/nothing/here.md');
    expect([response.status, await response.text()]).toEqual([
      404,
      'There is no answer at /api/nothing/here.\n',
    ]);
  });
});
