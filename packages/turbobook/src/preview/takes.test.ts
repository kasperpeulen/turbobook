import assert from 'node:assert/strict';

import { test } from 'vitest';

import { taken } from './takes.ts';

type Fn = (...args: any[]) => unknown;
const names = (fn: Fn) => {
  const found = taken(fn);
  return found ? [...found].join() : 'all';
};

test('what a function takes is read from the parameter it destructures', () => {
  const cases: [Fn, string][] = [
    [({ mount }) => mount, 'mount'],
    [async ({ args, mount }) => [args, mount], 'args,mount'],
    [async ({ args: { deep }, mount: show }) => [deep, show], 'args,mount'],
    [
      async function play({ canvas = [1, 2], mount }) {
        return [canvas, mount];
      },
      'canvas,mount',
    ],
    [
      {
        async play({ mount }: any) {
          return mount;
        },
      }.play,
      'mount',
    ],
    // Comments, as a dev server leaves them in.
    [async ({ canvas, /* shows the story */ mount }) => [canvas, mount], 'canvas,mount'],
    [
      async ({
        canvas, // the story's element
        mount,
      }) => [canvas, mount],
      'canvas,mount',
    ],
    [async ({ canvas /* , mount */ }) => canvas, 'canvas'],
    // Another name for something else, and a deeper `mount`.
    [({ canvas: mount }) => mount, 'canvas'],
    [({ args: { mount } }) => mount, 'args'],
    [({ parameters, canvasElement }) => [parameters, canvasElement], 'parameters,canvasElement'],
  ];
  assert.deepEqual(
    cases.map(([fn]) => names(fn)),
    cases.map(([, expected]) => expected),
  );
});

test('a function without a parameter takes nothing', () => {
  const nothing: Fn[] = [
    () => {},
    async () => {},
    function () {},
    async function named() {},
    { afterEach() {} }.afterEach,
    () => (({ mount }: any) => mount)({}),
  ];
  assert.deepEqual(
    nothing.map(names),
    nothing.map(() => ''),
  );
});

test('a function that takes its context whole may use all of it', () => {
  // prettier-ignore
  const whole: Fn[] = [(context) => context.mount(), context => context.mount(), async (context) => context.step({ mount: 1 }), (context) => (({ mount }) => mount)(context), function (context) { return context; }, ({ args, ...rest }) => [args, rest]];
  assert.deepEqual(
    whole.map(names),
    whole.map(() => 'all'),
  );
});
