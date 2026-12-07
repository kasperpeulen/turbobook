// What `meta.story` makes of what it is given, with a renderer that shows a story as text. No browser.
import assert from 'node:assert/strict';

import { test, vi } from 'vitest';

import type { StoryContext } from './csf.ts';
import { definePreview, type PreviewRenderer, type Story } from './define.ts';

// A run needs a page (`channel.ts` reads where it is), and nothing here runs a story.
vi.mock('./run.ts', () => ({ runStory: () => undefined }));

/** A renderer whose elements are text: a story without a `render` shows its component's name and its args. */
const text: PreviewRenderer<string> = {
  render: (args, { component }) => `${String(component)} ${JSON.stringify(args)}`,
  renderToCanvas: (canvas, context, story) => void (canvas.textContent = story(context)()),
};

/** What a story shows, with its own args: the context a run would hand it, as far as a render reads it. */
function shown(story: Story) {
  const canvas = { textContent: '' } as HTMLElement;
  const context = { args: story.composed.args, component: story.component } as StoryContext;
  story.render(canvas, context, (error) => {
    throw error;
  });
  return canvas.textContent;
}

const preview = definePreview(text, { decorators: [(Story) => `[${Story()}]`] });
const meta = preview.meta({ component: 'Button', args: { label: 'Hi' }, tags: ['kit'] });

test('a story of a function alone is the story whose render is that function', () => {
  const render = () => 'drawn';
  const short = meta.story(render);
  const long = meta.story({ render });

  // A function has a `name`, and it is not the story's: the story's own is read from its annotations.
  assert.equal(short.input.name, undefined);
  assert.deepEqual(short.input, { render });
  assert.equal(shown(short), '[drawn]');
  assert.equal(shown(short), shown(long));
  assert.deepEqual(short.composed, long.composed);
  assert.deepEqual(short.composed.tags, ['dev', 'test', 'kit']);
});

test('a story without a render of its own shows its component', () => {
  assert.equal(shown(meta.story()), '[Button {"label":"Hi"}]');
  assert.equal(shown(meta.story({ args: { label: 'Ho' } })), '[Button {"label":"Ho"}]');
});

test('what extends a story of a function keeps its render, until it says another', () => {
  const short = meta.story(() => 'drawn');
  assert.equal(shown(short.extend({ tags: ['more'] })), '[drawn]');
  assert.equal(shown(short.extend({ render: () => 'again' })), '[again]');
});
