// The architect's round-trip checks of the URL formats and the encoding. Run them with `pnpm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as c from './contracts.ts';

const state: c.PageState = {
  storyId: 'example-button--primary',
  args: { label: 'Hi & <there>', when: new Date('2026-01-02T03:04:05.000Z'), size: undefined, nested: { $weird: 1, list: [1, 'a', null] } },
  globals: { theme: 'dark' },
};

test('a story page URL parses back to the page state it was made from', () => {
  const url = c.storyPageUrl('/__storybook', state);
  assert.deepEqual(c.parseStoryPageUrl('/__storybook', url), state);
  assert.deepEqual(c.parseStoryPageUrl('/__storybook', 'http://localhost:6700' + url), state);
});

test('a story page URL without state is the bare path, with its trailing slash', () => {
  assert.equal(c.storyPageUrl('', { storyId: 'a--b', args: {}, globals: {} }), '/preview/a--b/');
});

test('a manager URL is not a story page URL', () => {
  assert.equal(c.parseStoryPageUrl('', '/story/a--b'), null);
});

test('the entry module is found from the story page URL', () => {
  assert.equal(c.storyEntryUrl('/preview/a--b/?args=%7B%7D'), '/preview/a--b/entry.js');
  assert.equal(c.storyEntryUrl('http://other.test/sb/preview/a--b?x=1'), 'http://other.test/sb/preview/a--b/entry.js');
});

test('a manager URL parses back to the location it was made from', () => {
  const story: c.ManagerLocation = { kind: 'story', storyId: 'a--b', panel: 'controls', args: { n: 1 }, globals: { theme: 'dark' } };
  assert.deepEqual(c.parseManagerHref('/__storybook', c.managerHref('/__storybook', story)), story);
  const docs: c.ManagerLocation = { kind: 'docs', docsId: 'a--docs', globals: {} };
  assert.deepEqual(c.parseManagerHref('', c.managerHref('', docs)), docs);
});

test('any other manager path is a page', () => {
  assert.deepEqual(c.parseManagerHref('/sb', '/sb/settings/about'), { kind: 'page', path: '/settings/about' });
});

test('a query that is not JSON reads as empty', () => {
  assert.deepEqual(c.parseManagerHref('', '/story/a--b?args=not-json'), { kind: 'story', storyId: 'a--b', panel: undefined, args: {}, globals: {} });
});

test('what cannot leave the story page is encoded as a marker', () => {
  class Money {}
  const encoded = c.encodeValue({ onClick() {}, icon: { $$typeof: Symbol.for('react.transitional.element'), type: { displayName: 'Icon' } }, price: new Money(), big: 10n });
  assert.deepEqual(encoded, { onClick: { $fn: 'onClick' }, icon: { $jsx: 'Icon' }, price: { $instance: 'Money' }, big: { $instance: '10' } });
  assert.ok(c.isOpaque((c.decodeValue(encoded) as { onClick: unknown }).onClick));
});

test('the page state of a story is its args, and the session globals with its own on top', () => {
  const session: c.SessionState = { tab: 't', globals: { theme: 'dark' }, stories: { x: { args: { a: 1 }, globals: { 'a11y/highlight': ['#b'] } } } };
  assert.deepEqual(c.pageStateFor(session, 'x'), { storyId: 'x', args: { a: 1 }, globals: { theme: 'dark', 'a11y/highlight': ['#b'] } });
});

test('a message up is recognised by its version', () => {
  assert.ok(c.isUp({ sb: 2, type: 'report' }));
  assert.ok(!c.isUp({ sb: 1, type: 'report' }));
});
