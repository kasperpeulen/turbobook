// The rules of the sidebar tree, on a tree of its own. The checks in a browser (`tools/sidebar-checks.mjs`)
// use these rules to say what a page should show, so this is where the rules themselves are checked.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ALL, ancestors, countTags, DOCS_TAG, filterByTags, isOpenIn, leadingTo, neighbour, visibleRows, type Row } from './tree.ts';

const rows: Row[] = [
  ['lib', 'Lib', 'r', 0],
  ['lib-button', 'Button', 'c', 1],
  ['lib-button--docs', 'Docs', 'd', 2],
  ['lib-button--primary', 'Primary', 's', 2, ['play-fn']],
  ['lib-button--small', 'Small', 's', 2],
  ['lib-forms', 'Forms', 'g', 1],
  ['lib-forms-input', 'Input', 'c', 2],
  ['lib-forms-input--empty', 'Empty', 's', 3, ['new']],
  ['lib-forms-input--filled', 'Filled', 's', 3, ['new', 'play-fn']],
  ['intro--docs', 'Intro', 'd', 0],
];
const names = (list: (Row | undefined)[]) => list.map((row) => row?.[1]);

test('the branches above a row, nearest first', () => {
  assert.deepEqual(ancestors(rows, 'lib-forms-input--filled'), ['lib-forms-input', 'lib-forms', 'lib']);
  assert.deepEqual(ancestors(rows, 'intro--docs'), []);
  assert.deepEqual(ancestors(rows, 'not-there'), []);
});

test('a tree nobody touched shows its sections and what is right under them', () => {
  assert.deepEqual(names(visibleRows(rows, isOpenIn({}))), ['Lib', 'Button', 'Forms', 'Intro']);
});

test('a page opens the way to itself, and nothing else', () => {
  const open = leadingTo(rows, 'lib-forms-input--filled');
  assert.deepEqual(names(visibleRows(rows, isOpenIn(open))), ['Lib', 'Button', 'Forms', 'Input', 'Empty', 'Filled', 'Intro']);
});

test('a section that was closed hides everything under it', () => {
  assert.deepEqual(names(visibleRows(rows, isOpenIn({ lib: false, 'lib-button': true }))), ['Lib', 'Intro']);
});

test('expand all is one entry, and a branch can still be closed under it', () => {
  assert.equal(visibleRows(rows, isOpenIn({ [ALL]: true })).length, rows.length);
  assert.deepEqual(names(visibleRows(rows, isOpenIn({ [ALL]: true, 'lib-forms': false }))), ['Lib', 'Button', 'Docs', 'Primary', 'Small', 'Forms', 'Intro']);
});

test('the tag filter keeps the pages with one of the tags, and the branches that lead to them', () => {
  assert.deepEqual(names(filterByTags(rows, ['new'])), ['Lib', 'Forms', 'Input', 'Empty', 'Filled']);
  assert.deepEqual(names(filterByTags(rows, ['play-fn', DOCS_TAG])), ['Lib', 'Button', 'Docs', 'Primary', 'Forms', 'Input', 'Filled', 'Intro']);
  assert.equal(filterByTags(rows, []), rows);
});

test('tags are counted per page, and a docs page counts as one', () => {
  assert.deepEqual([...countTags(rows)], [[DOCS_TAG, 2], ['play-fn', 2], ['new', 2]]);
});

test('next and previous page walk the pages in reading order', () => {
  assert.deepEqual(names([neighbour(rows, 'lib-button--small', 1, 'page'), neighbour(rows, 'lib-forms-input--empty', -1, 'page')]), ['Empty', 'Small']);
  assert.equal(neighbour(rows, 'intro--docs', 1, 'page'), undefined);
  assert.equal(neighbour(rows, 'lib-button--docs', -1, 'page'), undefined);
});

test('next and previous component arrive at the first page of that component', () => {
  assert.deepEqual(names([neighbour(rows, 'lib-button--small', 1, 'component'), neighbour(rows, 'lib-forms-input--filled', -1, 'component')]), ['Empty', 'Docs']);
  // A page that is not under a component counts as one of its own.
  assert.deepEqual(names([neighbour(rows, 'lib-forms-input--empty', 1, 'component'), neighbour(rows, 'intro--docs', -1, 'component')]), ['Intro', 'Empty']);
});

test('from a page that is not in the tree, next and previous go to the first page that is', () => {
  assert.deepEqual(names([neighbour(rows, 'settings', 1, 'page'), neighbour(rows, undefined, -1, 'component')]), ['Docs', 'Docs']);
});
