// What is typed next to a story, as JavaScript a story page can run.
import assert from 'node:assert/strict';
import { compileFunction } from 'node:vm';

import { test } from 'vitest';

import { compile } from './compile.ts';

/** Runs what `compile` made as a story page does: a CommonJS module, with the names of a story file. */
function run(compiled: string | undefined, names: Record<string, unknown>) {
  assert.ok(compiled !== undefined);
  const exports: { default?: (...args: unknown[]) => unknown } = {};
  const jsx = (type: unknown, props: object) => ({ type, props });
  compileFunction(compiled, ['require', 'exports', ...Object.keys(names)])(
    () => ({ jsx, jsxs: jsx }),
    exports,
    ...Object.values(names),
  );
  return exports.default!;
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
  )() as { props: { children: { props: object }[] } };
  assert.deepEqual(
    drawn.props.children.map((child) => child.props),
    [{ size: 'sm' }, { size: 'lg' }],
  );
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
