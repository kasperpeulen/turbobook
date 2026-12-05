// What is typed next to a story, as JavaScript a story page can run.
import assert from 'node:assert/strict';
import { compileFunction } from 'node:vm';

import { test } from 'vitest';

import { jsxOf } from '../../preview/edit.ts';
import { compile } from './compile.ts';

/** Runs what `compile` made as a story page does: one expression, with the names of a story file and the page's JSX. */
function run(compiled: string | undefined, names: Record<string, unknown>) {
  assert.ok(compiled !== undefined);
  // A runtime that says what it was called with.
  const jsx = (type: unknown, props: object, key?: unknown) => ({
    type,
    props,
    ...(key !== undefined && { key }),
  });
  return compileFunction(`return ${compiled}`, ['__turbobook', ...Object.keys(names)])(
    jsxOf({ jsx, jsxs: jsx, Fragment: 'Fragment' }),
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
  )() as { props: { children: object[] } };
  // A key is the runtime's third argument, not a prop.
  assert.deepEqual(drawn.props.children, [
    { type: Button, props: { size: 'sm' }, key: 'sm' },
    { type: Button, props: { size: 'lg' }, key: 'lg' },
  ]);
});

test('children are props, and a fragment is the runtime’s', () => {
  assert.deepEqual(run(compile('<>\n  <i />\n  <b>x</b>\n</>', true), {})(), {
    type: 'Fragment',
    props: {
      children: [
        { type: 'i', props: {} },
        { type: 'b', props: { children: 'x' } },
      ],
    },
  });
  // The code may end in a comment.
  assert.deepEqual(run(compile('<i /> // done', true), {})(), { type: 'i', props: {} });
});

test('a function is that function, with its types taken out', () => {
  const arrow = compile(
    '(args: { label: string }) => <b title={args.label as string}>x</b>',
    false,
  );
  assert.deepEqual(run(arrow, {})({ label: 'Go' }), {
    type: 'b',
    props: { title: 'Go', children: 'x' },
  });
  const declared = compile('function Counter({ start }) {\n  return <b>{start + 1}</b>;\n}', false);
  assert.deepEqual(run(declared, {})({ start: 1 }), { type: 'b', props: { children: 2 } });
});

test('code that does not compile is nothing', () => {
  assert.equal(compile('<div>\n  <Button\n</div>', true), undefined);
  assert.equal(compile('(args) => (', false), undefined);
});
