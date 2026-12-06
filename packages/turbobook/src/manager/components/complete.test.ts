// What the editor of a story's code offers, by where the caret is.
import assert from 'node:assert/strict';

import { CompletionContext } from '@codemirror/autocomplete';
import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { test } from 'vitest';

import { completions, type Tags } from './complete.ts';

const prop = (
  name: string,
  kind: 'string' | 'boolean' | 'enum' | 'function',
  options?: string[],
) => ({
  name,
  kind,
  options,
  description: '',
  required: false,
  type: options?.join(' | ') ?? kind,
});
const TAGS = {
  Button: [
    prop('label', 'string'),
    prop('primary', 'boolean'),
    prop('size', 'enum', ["'small'", "'large'"]),
    prop('onClick', 'function'),
  ],
  // A prop whose type lists its values, as an optional prop's does.
  Menu: [
    prop('open', 'boolean'),
    { ...prop('side', 'string'), kind: 'other', type: '"top" | "bottom" | null | undefined' },
  ],
} as Tags;

/** What is offered at `|` of the code: the labels, and where what is picked goes in. */
function offered(code: string, explicit = false) {
  const pos = code.indexOf('|');
  const doc = code.replace('|', '');
  const state = EditorState.create({
    doc,
    extensions: [javascript({ jsx: true, typescript: true })],
  });
  ensureSyntaxTree(state, doc.length, 1000);
  const result = completions(TAGS, new CompletionContext(state, pos, explicit));
  return result && { labels: result.options.map((option) => option.label), from: result.from };
}

test('after `<`, and in a tag\u2019s name: the components the story\u2019s file has', () => {
  assert.deepEqual(offered('<|'), { labels: ['Button', 'Menu'], from: 1 });
  assert.deepEqual(offered('<div>\n  <Bu|\n</div>'), { labels: ['Button', 'Menu'], from: 9 });
  // A closing tag names what was opened.
  assert.equal(offered('<Button></Bu|'), null);
});

test('inside a tag: the props of its component that it does not have yet', () => {
  assert.deepEqual(offered('<Button |'), {
    labels: ['label', 'primary', 'size', 'onClick'],
    from: 8,
  });
  assert.deepEqual(offered('<Button primary si| />'), {
    labels: ['label', 'size', 'onClick'],
    from: 16,
  });
  assert.deepEqual(offered('(args) => <Menu {...args} |/>'), {
    labels: ['open', 'side'],
    from: 26,
  });
  // Of a tag nothing is known of, nothing.
  assert.equal(offered('<div cl|'), null);
  // Right after an attribute, without a space, only when it is asked for.
  assert.equal(offered('<Button label="x"| />'), null);
});

test('between the quotes of a prop that has a few values: those values', () => {
  assert.deepEqual(offered('<Button size="|" />'), { labels: ['small', 'large'], from: 14 });
  assert.deepEqual(offered('<Button size="la|" />'), { labels: ['small', 'large'], from: 14 });
  assert.deepEqual(offered('<Menu side="|" />'), { labels: ['top', 'bottom'], from: 12 });
  assert.equal(offered('<Button label="|" />'), null);
  assert.equal(offered('<Button size="small"| />'), null);
});
