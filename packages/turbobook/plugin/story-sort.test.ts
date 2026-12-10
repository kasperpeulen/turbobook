// Storybook's `storySorts`, as its own tests have them (`shared/story-index/storySort.test.ts`).
import assert from 'node:assert/strict';

import { test } from 'vitest';

import type { SortEntry } from '../src/shared/contracts.ts';
import { combineStorySorts, storySort } from './story-sort.ts';

const entry = (title: string, name = 'name'): SortEntry => ({
  id: `${title}--${name}`,
  title,
  name,
  importPath: title,
  type: 'story',
  tags: [],
});
const [a, b, aA, aB, bAA, bB, c] = ['a', 'b', 'a / a', 'a / b', 'b / a / a', 'b / b', 'c'].map(
  (title) => entry(title),
);

test('without a method, what the order does not name keeps its place', () => {
  assert.equal(storySort()(a, b), 0);
  assert.equal(storySort()(b, a), 0);
});

test('alphabetical: by name, part by part, the shorter title first', () => {
  const sort = storySort({ method: 'alphabetical' });
  assert.ok(sort(a, b) < 0);
  assert.ok(sort(aA, aB) < 0);
  assert.ok(sort(aA, b) < 0);
  assert.ok(sort(a, aA) < 0);
  assert.ok(sort(bAA, bB) < 0);
});

test('an order, nested for what is under a name, with * for every name it does not have', () => {
  const sort = storySort({ order: ['b', ['b', 'a'], '*', 'a'] });
  assert.ok(sort(b, a) < 0);
  assert.ok(sort(c, a) < 0);
  assert.ok(sort(b, c) < 0);
  assert.ok(sort(bB, bAA) < 0);
});

test('names count too with includeNames', () => {
  const sort = storySort({ method: 'alphabetical', includeNames: true });
  assert.ok(sort(entry('c', 'a'), entry('c', 'b')) < 0);
  assert.equal(storySort({ method: 'alphabetical' })(entry('c', 'a'), entry('c', 'b')), 0);
});

test('each sorter breaks the ties of those before it; an array is an order, a function a comparator', () => {
  const sort = combineStorySorts([['b'], (x, y) => x.title.localeCompare(y.title)]);
  assert.ok(sort(b, a) < 0);
  assert.ok(sort(a, c) < 0);
});
