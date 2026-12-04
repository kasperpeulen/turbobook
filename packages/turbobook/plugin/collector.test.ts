// The collector against pages that speak as a story page does. It needs the Chrome that is
// installed; without one these tests are skipped, as the collector itself goes without.
import assert from 'node:assert/strict';

import { afterAll, test } from 'vitest';

import { createCollector, type Fact } from './collector.ts';

const origin = 'http://turbobook.localhost';
/** A page that posts these reports, in this order. `then` is script that runs after the last one. */
const page = (
  steps: string,
) => `<!doctype html><div id="root" style="height:100px"></div><script type="module">
const id = decodeURIComponent(location.pathname.split('/')[2]);
const report = (kind, value) => parent.postMessage({ turbobook: 2, type: 'report', doc: 'd', run: 1, storyId: id, url: location.pathname, kind, scope: 'story', mode: 'fact', value }, '*');
const root = document.getElementById('root');
new ResizeObserver(() => report('core/height', { height: root.offsetHeight, width: innerWidth })).observe(root);
const frame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
${steps}
</script>`;
const PAGES: Record<string, string> = {
  plain: page(
    `report('core/render', { phase: 'loading' }); await frame(); report('core/render', { phase: 'rendered' }); report('core/render', { phase: 'played' });`,
  ),
  // Play makes the story taller and says at once that it is over. The page measures itself a frame later.
  grows: page(
    `report('core/render', { phase: 'loading' }); await frame(); report('core/render', { phase: 'rendered' }); root.style.height = '300px'; report('core/render', { phase: 'played' });`,
  ),
  fails: page(
    `report('core/render', { phase: 'loading' }); report('core/render', { phase: 'failed', status: 'error', error: { message: 'It broke.' } });`,
  ),
  silent: `<!doctype html><p>Nothing here speaks.</p>`,
  // It loads and never comes up.
  stuck: page(`report('core/render', { phase: 'loading' });`),
  // It renders, and its play function never ends.
  endless: page(
    `report('core/render', { phase: 'loading' }); await frame(); report('core/render', { phase: 'rendered' });`,
  ),
};
const collector = createCollector({
  url: (storyId) => `${origin}/preview/${storyId}/`,
  serve: {
    origin,
    file: async (pathname) =>
      pathname.split('/')[2] in PAGES
        ? { body: Buffer.from(PAGES[pathname.split('/')[2]]), contentType: 'text/html' }
        : undefined,
  },
  concurrency: 2,
  patience: 1500,
});
afterAll(() => collector.close());

const first = await collector.run('plain');
const skip = first === null;
const value = (facts: Fact[] | null, kind: string) =>
  facts?.find((fact) => fact.kind === kind)?.value as Record<string, unknown> | undefined;

test('a run resolves to the latest fact of each kind', { skip }, () => {
  assert.deepEqual(first!.map((fact) => fact.kind).sort(), ['core/height', 'core/render']);
  assert.deepEqual(value(first, 'core/render'), { phase: 'played' });
  assert.deepEqual(value(first, 'core/height'), { height: 100, width: 958 });
});

test('the height is the one the story has after play', { skip }, async () => {
  assert.equal(value(await collector.run('grows'), 'core/height')?.height, 300);
});

test('a failure the page reports is a fact', { skip }, async () => {
  assert.deepEqual(value(await collector.run('fails'), 'core/render'), {
    phase: 'failed',
    status: 'error',
    error: { message: 'It broke.' },
  });
});

test(
  'a page that is not there, or says nothing, or never comes up, is no fact about the story',
  { skip, timeout: 30_000 },
  async () => {
    const [missing, silent] = await Promise.all([
      collector.run('no-such-story'),
      collector.run('silent'),
    ]);
    assert.deepEqual(missing, []);
    assert.deepEqual(silent, []);
    assert.deepEqual(await collector.run('stuck'), []);
    // The pages those ran in are gone, and the next story runs as ever.
    assert.deepEqual(value(await collector.run('plain'), 'core/render'), { phase: 'played' });
  },
);

test(
  'a story that rendered and did not finish in time keeps what it reported',
  { skip },
  async () => {
    const facts = await collector.run('endless');
    assert.deepEqual(value(facts, 'core/render'), { phase: 'rendered' });
    assert.equal(value(facts, 'core/height')?.height, 100);
  },
);

test('a story that is asked for twice at once runs once', { skip }, async () => {
  const [a, b] = [collector.run('plain'), collector.run('plain')];
  assert.equal(a, b);
  await a;
});

test('closing ends the runs under way, and nothing runs after', { skip }, async () => {
  const other = createCollector({
    url: (storyId) => `${origin}/preview/${storyId}/`,
    serve: {
      origin,
      file: async () => ({ body: Buffer.from(PAGES.stuck), contentType: 'text/html' }),
    },
  });
  const running = other.run('stuck');
  await new Promise((resolve) => setTimeout(resolve, 500));
  await other.close();
  assert.equal(await running, null);
  assert.equal(await other.run('plain'), null);
});
