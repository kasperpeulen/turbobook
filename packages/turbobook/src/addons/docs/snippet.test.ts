// The JSX a story that is its component and its args is shown as, written from its args as they are now.
import assert from 'node:assert/strict';

import { test } from 'vitest';

import { printJsx, textOf } from './snippet.ts';

test('one prop on one line, more on a line each, in the order of their names', () => {
  assert.equal(textOf(printJsx('Button', { label: 'Go' })), '<Button label="Go" />');
  assert.equal(
    textOf(printJsx('Button', { primary: true, label: 'Button', onClick: { $fn: 'onClick' } })),
    '<Button\n  label="Button"\n  onClick={() => {}}\n  primary\n/>',
  );
});

test('each kind of value as it is written, and an arg that is not there is no prop', () => {
  assert.equal(
    textOf(
      printJsx('Box', {
        a: 1,
        b: false,
        c: null,
        d: 'say "hi"',
        e: ['x'],
        f: undefined,
        g: { $undefined: true },
        h: { $element: 'div#x' },
      }),
    ),
    '<Box\n  a={1}\n  b={false}\n  c={null}\n  d={"say \\"hi\\""}\n  e={[\'x\']}\n  h={div#x}\n/>',
  );
});

test('an object is written as code is', () => {
  assert.equal(
    textOf(
      printJsx('Header', {
        user: {
          name: "Jane O'Neil",
          tags: ['a'],
          'aria-x': 1,
          gone: undefined,
          onSave: { $fn: 'onSave' },
        },
      }),
    ),
    "<Header user={{ name: 'Jane O\\'Neil', tags: ['a'], 'aria-x': 1, onSave: () => {} }} />",
  );
});

test('text children stand between the tags', () => {
  assert.equal(textOf(printJsx('Badge', { children: 'New' })), '<Badge>New</Badge>');
});

test('every token has a kind that Shiki colours the same way', () => {
  assert.deepEqual(printJsx('Button', { size: 'small' }), [
    ['plain', '<'],
    ['tag', 'Button'],
    ['plain', ' '],
    ['attr', 'size'],
    ['operator', '='],
    ['string', '"small"'],
    ['plain', ' />'],
  ]);
});
