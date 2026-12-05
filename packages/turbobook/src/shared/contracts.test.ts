// The architect's round-trip checks of the URL formats and the encoding, and below them one check
// per fault that two reviews found in the code of the contracts. Run them with `pnpm test`.
import assert from 'node:assert/strict';

import { test } from 'vitest';

import * as c from './contracts.ts';

const state: c.PageState = {
  storyId: 'example-button--primary',
  args: {
    label: 'Hi & <there>',
    when: new Date('2026-01-02T03:04:05.000Z'),
    size: undefined,
    nested: { $weird: 1, list: [1, 'a', null] },
  },
  globals: { theme: 'dark' },
};

test('a story page URL parses back to the page state it was made from', () => {
  const url = c.storyPageUrl('/__turbobook', state);
  assert.deepEqual(c.parseStoryPageUrl('/__turbobook', url), state);
  assert.deepEqual(c.parseStoryPageUrl('/__turbobook', 'http://localhost:6700' + url), state);
});

test('a story page URL without state is the bare path, with its trailing slash', () => {
  assert.equal(c.storyPageUrl('', { storyId: 'a--b', args: {}, globals: {} }), '/preview/a--b/');
});

test('an edited story has its code in its page URL, as it was typed', () => {
  const code = `export const Primary = meta.story({\n  render: () => <Button label="a & b = 100%" />,\n});`;
  const state = { storyId: 'a--b', args: { size: 'large' }, globals: {}, code };
  const url = c.storyPageUrl('', state);
  assert.deepEqual(c.parseStoryPageUrl('', url), state);
  // A story nobody edited has no such parameter, and an edit to nothing is still an edit.
  assert.equal('code' in c.parseStoryPageUrl('', '/preview/a--b/')!, false);
  assert.equal(c.parseStoryPageUrl('', c.storyPageUrl('', { ...state, code: '' }))?.code, '');
  // The session gives a story its code on every page of it.
  const session = { tab: 't', globals: {}, stories: { 'a--b': { args: {}, globals: {}, code } } };
  assert.equal(c.pageStateFor(session, 'a--b').code, code);
  assert.equal('code' in c.pageStateFor(session, 'other--story'), false);
});

test('a manager URL is not a story page URL', () => {
  assert.equal(c.parseStoryPageUrl('', '/story/a--b'), null);
});

test('the entry module is found from the story page URL', () => {
  assert.equal(c.storyEntryUrl('/preview/a--b/?args=%7B%7D'), '/preview/a--b/entry.js');
  assert.equal(
    c.storyEntryUrl('http://other.test/turbobook/preview/a--b?x=1'),
    'http://other.test/turbobook/preview/a--b/entry.js',
  );
});

test('a manager URL parses back to the location it was made from', () => {
  const story: c.ManagerLocation = {
    kind: 'story',
    storyId: 'a--b',
    panel: 'controls',
    args: { n: 1 },
    globals: { theme: 'dark' },
  };
  assert.deepEqual(c.parseManagerHref('/__turbobook', c.managerHref('/__turbobook', story)), story);
  const docs: c.ManagerLocation = { kind: 'docs', docsId: 'a--docs', globals: {} };
  assert.deepEqual(c.parseManagerHref('', c.managerHref('', docs)), docs);
  const themed: c.ManagerLocation = { kind: 'docs', docsId: 'a--docs', globals: { theme: 'dark' } };
  assert.deepEqual(c.parseManagerHref('/turbobook', c.managerHref('/turbobook', themed)), themed);
});

test('any other manager path is a page', () => {
  assert.deepEqual(c.parseManagerHref('/turbobook', '/turbobook/settings/about'), {
    kind: 'page',
    path: '/settings/about',
    globals: {},
  });
  assert.deepEqual(c.parseManagerHref('/turbobook', '/turbobook'), {
    kind: 'page',
    path: '/',
    globals: {},
  });
});

test('a query that is not JSON reads as empty', () => {
  assert.deepEqual(c.parseManagerHref('', '/story/a--b?args=not-json'), {
    kind: 'story',
    storyId: 'a--b',
    panel: undefined,
    args: {},
    globals: {},
  });
});

test('what cannot leave the story page is encoded as a marker', () => {
  class Money {}
  const encoded = c.encodeValue({
    onClick() {},
    icon: { $$typeof: Symbol.for('react.transitional.element'), type: { displayName: 'Icon' } },
    price: new Money(),
    big: 10n,
  });
  assert.deepEqual(encoded, {
    onClick: { $fn: 'onClick' },
    icon: { $jsx: 'Icon' },
    price: { $instance: 'Money' },
    big: { $instance: '10' },
  });
  assert.ok(c.isOpaque((c.decodeValue(encoded) as { onClick: unknown }).onClick));
});

test('a spy reads by the name it was given, and a pattern by how it is written', () => {
  const spy = Object.assign(function Mock() {}, { getMockName: () => 'onSave' });
  assert.deepEqual(c.encodeValue([spy, { name: /subscribe/i }]), [
    { $fn: 'onSave' },
    { name: { $instance: '/subscribe/i' } },
  ]);
  // A function that only looks like a spy keeps its own name.
  assert.deepEqual(c.encodeValue(Object.assign(function save() {}, { getMockName: () => '' })), {
    $fn: 'save',
  });
});

test('the page state of a story is its args, and the session globals with its own on top', () => {
  const session: c.SessionState = {
    tab: 't',
    globals: { theme: 'dark' },
    stories: { x: { args: { a: 1 }, globals: { 'a11y/highlight': ['#b'] } } },
  };
  assert.deepEqual(c.pageStateFor(session, 'x'), {
    storyId: 'x',
    args: { a: 1 },
    globals: { theme: 'dark', 'a11y/highlight': ['#b'] },
  });
});

// ───────────── The faults of the two reviews, one check each ─────────────

const envelope = { turbobook: 2, doc: 'd', run: 1, storyId: 'a--b', url: '/preview/a--b/' };

test('a message up has this version, a whole envelope and a known type', () => {
  assert.ok(
    c.isUp({
      ...envelope,
      type: 'report',
      kind: 'core/render',
      scope: 'story',
      mode: 'fact',
      value: { phase: 'loading' },
    }),
  );
  assert.ok(c.isUp({ ...envelope, type: 'show', to: 'button--primary' }));
  assert.ok(
    c.isUp({
      ...envelope,
      type: 'key',
      key: { key: 'f', code: 'KeyF', alt: false, ctrl: false, meta: false, shift: false },
    }),
  );
  assert.ok(!c.isUp({ ...envelope, turbobook: 1, type: 'report' }));
  assert.ok(!c.isUp({ turbobook: 2, type: 'report' }), 'no envelope');
  for (const field of ['doc', 'run', 'storyId', 'url'])
    assert.ok(!c.isUp({ ...envelope, [field]: undefined, type: 'report' }), `no ${field}`);
  assert.ok(!c.isUp({ ...envelope, run: NaN, type: 'report' }), 'a run that is not a count');
  assert.ok(!c.isUp({ ...envelope, type: 'later' }), 'a type this file does not know');
  assert.ok(!c.isUp(null));
  assert.ok(!c.isUp('turbobook'));
});

test('a cycle is encoded as a marker', () => {
  // Four keys that point back made 156 million nodes; five ran Node out of memory.
  const self: Record<string, unknown> = { name: 'self' };
  for (const key of ['a', 'b', 'c', 'd', 'e']) self[key] = self;
  const circular = { $instance: 'circular' };
  assert.deepEqual(c.encodeValue(self), {
    name: 'self',
    a: circular,
    b: circular,
    c: circular,
    d: circular,
    e: circular,
  });

  // A tree whose children link back to their parent, as normalized data or a menu does.
  type Node = { parent: Node | null; children: Node[] };
  const tree = (depth: number, parent: Node | null = null): Node => {
    const node: Node = { parent, children: [] };
    if (depth > 0) for (let i = 0; i < 3; i++) node.children.push(tree(depth - 1, node));
    return node;
  };
  // 40 nodes: each is encoded once, with a marker where it points back up.
  const encoded = JSON.stringify(c.encodeValue(tree(3)));
  assert.equal(encoded.split('"children"').length - 1, 40);
  assert.equal(encoded.split('circular').length - 1, 39);

  const list: unknown[] = [1];
  list.push(list);
  assert.deepEqual(c.encodeValue(list), [1, circular]);
});

test('objects that point at each other are cut off by size', () => {
  // Twelve users who are each other's friends: no path is endless, but there is no end of paths.
  // With the cycle check alone this encoded to 51 MB.
  const users = Array.from({ length: 12 }, (_, n) => ({
    name: `user ${n}`,
    friends: [] as unknown[],
  }));
  for (const user of users) user.friends = users.filter((other) => other !== user);
  const encoded = JSON.stringify(c.encodeValue(users[0]));
  assert.match(encoded, /too large/);
  assert.ok(encoded.length < 1_000_000, `${encoded.length} characters`);
  // Size is not what a long, flat list is cut off by.
  const rows = Array.from({ length: 5000 }, (_, n) => ({ n }));
  assert.deepEqual(c.encodeValue(rows), rows);
});

test('a key or a name that JavaScript treats specially is data', () => {
  // Assigned as a key, `__proto__` set the prototype of the result and the key was gone.
  assert.equal(
    JSON.stringify(c.encodeValue(JSON.parse('{"__proto__":1,"a":2}'))),
    '{"__proto__":1,"a":2}',
  );
  const unnamed = Object.defineProperty(() => {}, 'name', { value: 7 });
  assert.deepEqual(c.encodeValue(unnamed), { $fn: 'anonymous' });
});

test('args or globals that are one tagged value, not a record, read as empty', () => {
  const page = (args: string) =>
    c.parseStoryPageUrl('', '/preview/a--b/?args=' + encodeURIComponent(args));
  assert.deepEqual(page('{"$date":"2020-01-01T00:00:00.000Z"}')?.args, {});
  assert.deepEqual(page('{"$fn":"onClick"}')?.args, {});
  assert.deepEqual(page('[1]')?.args, {});
  // An arg that is itself named like a tag is a record, and is written wrapped.
  assert.deepEqual(page(JSON.stringify(c.encodeValue({ $fn: 1 })))?.args, { $fn: 1 });
});

test('a property that throws when it is read does not throw the encoding', () => {
  // `Storage.prototype` is like this in a browser: a plain object to look at, with a getter that needs a real storage.
  const prototype = Object.create(Object.prototype, {
    length: {
      get: () => {
        throw new TypeError('Illegal invocation');
      },
      enumerable: true,
    },
    constructor: { value: function Storage() {} },
  });
  assert.deepEqual(c.encodeValue([prototype, 'setItem']), [{ $instance: 'Storage' }, 'setItem']);
  assert.deepEqual(
    c.encodeValue({
      ok: 1,
      broken: {
        get value(): never {
          throw new Error('no');
        },
      },
    }),
    { ok: 1, broken: { $instance: 'Object' } },
  );
  // A proxy that was revoked throws at every look, and so does one whose traps throw.
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  const hostile = new Proxy(
    {},
    {
      has: () => {
        throw new Error('no');
      },
      get: () => {
        throw new Error('no');
      },
      getPrototypeOf: () => {
        throw new Error('no');
      },
    },
  );
  assert.deepEqual(c.encodeValue([proxy, hostile, 1]), [
    { $instance: 'object' },
    { $instance: 'object' },
    1,
  ]);
});

test('the steps of a run are its entries folded: one step per id, in the order they started', () => {
  const steps = c.foldSteps([
    { id: 1, name: 'step', args: ['Fill in'], status: 'running' },
    {
      id: 2,
      parent: 1,
      name: 'userEvent.type',
      args: [{ $element: 'input' }, 'ada'],
      waits: true,
      status: 'running',
    },
    { id: 2, status: 'passed', ms: 12 },
    { id: 3, parent: 1, name: 'expect.toBe', args: [1], subject: 2, status: 'running' },
    { id: 3, status: 'failed', ms: 0, error: { message: 'expected 2 to be 1' } },
    { id: 1, status: 'failed', ms: 14, error: { message: 'expected 2 to be 1' } },
    { id: 4, name: 'canvas.findByRole', args: ['status'], status: 'running' },
  ]);
  assert.deepEqual(steps, [
    {
      id: 1,
      name: 'step',
      args: ['Fill in'],
      status: 'failed',
      ms: 14,
      error: { message: 'expected 2 to be 1' },
    },
    {
      id: 2,
      parent: 1,
      name: 'userEvent.type',
      args: [{ $element: 'input' }, 'ada'],
      waits: true,
      status: 'passed',
      ms: 12,
    },
    {
      id: 3,
      parent: 1,
      name: 'expect.toBe',
      args: [1],
      subject: 2,
      status: 'failed',
      ms: 0,
      error: { message: 'expected 2 to be 1' },
    },
    // It never ended: the run was over first.
    { id: 4, name: 'canvas.findByRole', args: ['status'], status: 'running' },
  ]);
});

test('an object that is used twice is not a cycle', () => {
  const shared = { x: 1 };
  assert.deepEqual(c.encodeValue({ a: shared, b: shared, list: [shared, shared] }), {
    a: { x: 1 },
    b: { x: 1 },
    list: [{ x: 1 }, { x: 1 }],
  });
});

test('nesting past the limit is cut off, and the limit is not passed to a caller of map', () => {
  let deep: unknown = 'leaf';
  for (let i = 0; i < 20; i++) deep = { deep };
  assert.match(JSON.stringify(c.encodeValue(deep)), /too deep/);
  // `encodeValue` took the depth as a second argument, which `map` filled with the index.
  assert.deepEqual(
    Array.from({ length: 20 }, () => ({ x: 1 }))
      .map(c.encodeValue)
      .at(-1),
    { x: 1 },
  );
});

test('an invalid date stays a date', () => {
  const encoded = c.encodeValue(new Date(NaN));
  assert.deepEqual(encoded, { $date: 'Invalid Date' });
  const decoded = c.decodeValue(encoded);
  assert.ok(decoded instanceof Date && Number.isNaN(decoded.getTime()));
  // A date that someone wrote by hand in a URL: the state it parses to can be written as a URL again.
  const state = c.parseStoryPageUrl(
    '',
    '/preview/a--b/?args=' + encodeURIComponent('{"when":{"$date":"x"}}'),
  );
  assert.ok(state);
  assert.deepEqual(c.parseStoryPageUrl('', c.storyPageUrl('', state)), state);
});

test('an href that is not a URL, or an id with a broken percent escape, is not thrown on', () => {
  assert.equal(c.parseStoryPageUrl('', 'http://'), null);
  assert.equal(c.parseManagerHref('', 'http://'), null);
  assert.equal(c.parseStoryPageUrl('', '/preview/%E0%A4%A/'), null);
  // Under the base, and not a story: a page, which the router answers with "not found".
  assert.deepEqual(c.parseManagerHref('', '/story/%E0%A4%A'), {
    kind: 'page',
    path: '/story/%E0%A4%A',
    globals: {},
  });
});

test('a URL that is not under the base is not a manager URL', () => {
  assert.equal(c.parseManagerHref('/turbobook', '/turbobookx/story/a--b'), null);
  assert.equal(c.parseManagerHref('/__turbobook', '/story/a--b'), null);
  assert.deepEqual(c.parseManagerHref('/turbobook', '/turbobook/story/a--b'), {
    kind: 'story',
    storyId: 'a--b',
    panel: undefined,
    args: {},
    globals: {},
  });
});

test('a settings or addon page keeps the globals of the session', () => {
  const page: c.ManagerLocation = {
    kind: 'page',
    path: '/settings/about',
    globals: { theme: 'dark' },
  };
  const href = c.managerHref('/turbobook', page);
  assert.equal(href, '/turbobook/settings/about?globals=%7B%22theme%22%3A%22dark%22%7D');
  assert.deepEqual(c.parseManagerHref('/turbobook', href), page);
});

test('the id of an inline story has one separator, like any story id', () => {
  assert.equal(c.inlineStoryId('configure--docs', 2), 'configure--docs-inline-2');
  assert.equal(c.inlineStoryId('configure--docs', 2).split('--').length, 2);
});

test('the change signal has an address', () => {
  assert.equal(c.eventsUrl('/__turbobook'), '/__turbobook/_events');
});

test('an element of the page is encoded as a selector would name it, and is a marker', () => {
  // Node has no elements: this stands in for the page's own.
  class Element {
    localName = 'button';
    id = 'save';
    classList = ['primary', 'large'];
  }
  Object.assign(globalThis, { Element });
  try {
    assert.deepEqual(
      c.encodeValue([new Element(), Object.assign(new Element(), { id: '', classList: [] })]),
      [{ $element: 'button#save.primary.large' }, { $element: 'button' }],
    );
  } finally {
    Reflect.deleteProperty(globalThis, 'Element');
  }
  assert.equal(c.isOpaque({ $element: 'p' }), true);
  assert.deepEqual(c.decodeValue({ $element: 'p' }), { $element: 'p' });
});
