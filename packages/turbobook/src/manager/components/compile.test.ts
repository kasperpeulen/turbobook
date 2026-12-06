// What is typed next to a story, as JavaScript a story page can run.
import assert from 'node:assert/strict';
import { compileFunction } from 'node:vm';

import { test } from 'vitest';

import { compile } from './compile.ts';

/** Runs what `compile` made as a story page does: one expression, with the names of a story file and a renderer's JSX. */
function run(compiled: string | undefined, names: Record<string, unknown>) {
  assert.ok(compiled !== undefined);
  // A renderer's JSX that says what it was called with.
  const createElement = (type: unknown, props: object | null, ...children: unknown[]) => ({
    type,
    props,
    ...(children.length > 0 && { children }),
  });
  return compileFunction(`return ${compiled}`, ['__turbobook', ...Object.keys(names)])(
    { createElement, Fragment: 'Fragment' },
    ...Object.values(names),
  ) as (...args: unknown[]) => unknown;
}

test('a piece of JSX is a render function that returns it', () => {
  const Button = () => null;
  assert.deepEqual(run(compile('<Button label="Go" primary />', true), { Button })(), {
    type: Button,
    props: { label: 'Go', primary: true },
  });
  // Over several lines, and with what a story file has at its top.
  const SIZES = ['sm', 'lg'];
  const drawn = run(
    compile(
      '<div>\n  {SIZES.map((size) => (\n    <Button key={size} size={size} />\n  ))}\n</div>',
      true,
    ),
    { Button, SIZES },
  )() as { children: unknown[] };
  // A tag's children come after its props, and its key is among them: a renderer's own JSX takes it from there.
  assert.deepEqual(drawn.children, [
    [
      { type: Button, props: { key: 'sm', size: 'sm' } },
      { type: Button, props: { key: 'lg', size: 'lg' } },
    ],
  ]);
});

test('a fragment is the renderer’s, and the code may end in a comment', () => {
  assert.deepEqual(run(compile('<>\n  <i />\n  <b>x</b>\n</>', true), {})(), {
    type: 'Fragment',
    props: null,
    children: [
      { type: 'i', props: null },
      { type: 'b', props: null, children: ['x'] },
    ],
  });
  assert.deepEqual(run(compile('<i /> // done', true), {})(), { type: 'i', props: null });
});

test('a function is that function, with its types taken out', () => {
  const arrow = compile(
    '(args: { label: string }) => <b title={args.label as string}>x</b>',
    false,
  );
  assert.deepEqual(run(arrow, {})({ label: 'Go' }), {
    type: 'b',
    props: { title: 'Go' },
    children: ['x'],
  });
  const declared = compile('function Counter({ start }) {\n  return <b>{start + 1}</b>;\n}', false);
  assert.deepEqual(run(declared, {})({ start: 1 }), { type: 'b', props: null, children: [2] });
});

test('code that does not compile is nothing', () => {
  assert.equal(compile('<div>\n  <Button\n</div>', true), undefined);
  assert.equal(compile('(args) => (', false), undefined);
});
