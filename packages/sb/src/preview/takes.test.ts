import assert from 'node:assert/strict';
import { test } from 'node:test';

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
    [{ async play({ mount }: any) {} }.play, 'mount'],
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
    // A default is not read: what is in a text or in brackets is no part of the parameter's own names.
    [({ url = 'http://x', mount }) => [url, mount], 'url,mount'],
    [({ close = '}', sep = ",", mount }) => [close, sep, mount], 'close,sep,mount'],
    [({ label = `a ${[1, '}'].join(`,${'`'}`)} }`, mount }) => [label, mount], 'label,mount'],
    [({ check = ({ mount }: any) => mount, list = [1, { mount: 2 }], args }) => [check, list, args], 'check,list,args'],
    [({ mount } = {} as any) => mount, 'mount'],
    // As a build writes it.
    [new Function('return async({mount:e,expect:t="}"})=>{}')(), 'mount,expect'],
  ];
  assert.deepEqual(cases.map(([fn]) => names(fn)), cases.map(([, expected]) => expected));
});

test('a function without a parameter takes nothing', () => {
  const nothing: Fn[] = [() => {}, async () => {}, function () {}, async function named() {}, { afterEach() {} }.afterEach, () => (({ mount }: any) => mount)({})];
  assert.deepEqual(nothing.map(names), nothing.map(() => ''));
});

test('a function that takes its context whole may use all of it', () => {
  // prettier-ignore
  const whole: Fn[] = [(context) => context.mount(), context => context.mount(), async (context) => context.step({ mount: 1 }), (context) => (({ mount }) => mount)(context), function (context) { return context; }, ({ args, ...rest }) => [args, rest]];
  assert.deepEqual(whole.map(names), whole.map(() => 'all'));
});

test('what it cannot read is an error, and never a guess', () => {
  const play = ({ mount }: any) => mount;
  // prettier-ignore
  const unreadable: [Fn, RegExp][] = [
    // Bound, it has no source: it would read as a function that takes nothing, and never get its tools.
    [play.bind(null), /it is bound or built in/],
    [Math.max, /it is bound or built in/],
    // A division, or the start of a pattern that may hold a bracket: a parser could tell, this cannot.
    [({ ratio = 1 / 2, mount }) => [ratio, mount], /a `\/` in its parameter/],
    [({ pattern = /}/, mount }) => [pattern, mount], /a `\/` in its parameter/],
    [({ 'aria-label': label, mount }) => [label, mount], /not a plain name/],
    [class {} as unknown as Fn, /not written as a function/],
  ];
  for (const [fn, message] of unreadable) assert.throws(() => taken(fn), message);
  assert.throws(() => taken(play.bind(null)), /Cannot read what this function takes from its context.*\(\{ canvas, expect \}\) => …/s);
});
