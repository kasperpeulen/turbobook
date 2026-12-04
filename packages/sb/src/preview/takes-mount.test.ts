import assert from 'node:assert/strict';
import { test } from 'node:test';

import { takesMount } from './takes-mount.ts';

test('a play function that takes mount in its parameter shows the story itself', () => {
  const takes: ((...args: any[]) => unknown)[] = [
    ({ mount }) => mount,
    async ({ args, mount }) => [args, mount],
    async ({ args: { deep }, mount: show, ...rest }) => [deep, show, rest],
    async function play({ canvas = [1, 2], mount }) {
      return [canvas, mount];
    },
    { async play({ mount }: any) {} }.play,
    // Comments, as a dev server leaves them in.
    async ({ canvas, /* shows the story */ mount }) => [canvas, mount],
    async ({
      canvas, // the story's element
      mount,
    }) => [canvas, mount],
  ];
  const leaves: ((...args: any[]) => unknown)[] = [
    () => {},
    ({ canvas }) => canvas,
    // Another name for something else, a deeper `mount`, and a `mount` that is only used in the body.
    ({ canvas: mount }) => mount,
    ({ args: { mount } }) => mount,
    (context) => context.mount(),
    async (context) => context.step({ mount: 1 }),
    (context) => (({ mount }) => mount)(context),
    async ({ canvas /* , mount */ }) => canvas,
  ];
  assert.deepEqual(takes.map(takesMount), takes.map(() => true));
  assert.deepEqual(leaves.map(takesMount), leaves.map(() => false));
});
