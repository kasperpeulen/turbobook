// What a story is made of its preview, its meta and itself: the rules taken from Storybook's
// `composeStory`. They need no browser.
import assert from 'node:assert/strict';

import { test } from 'vitest';

import { compose, runAfterEach, type PlayContext, type StoryContext } from './csf.ts';

const context = (): StoryContext => ({
  storyId: 's',
  args: {},
  globals: {},
  argTypes: {},
  parameters: {},
  tags: [],
  loaded: {},
  canvasElement: undefined as never,
  abortSignal: new AbortController().signal,
});

test('args replace each other, parameters and argTypes merge all the way down', () => {
  const story = compose([
    {
      args: { a: 1, b: { x: 1 } },
      parameters: { layout: 'padded', docs: { a: 1, list: [1] } },
      argTypes: { a: { control: 'number', description: 'A' } },
    },
    { args: { b: { y: 2 } }, parameters: { docs: { b: 2, list: [2] } } },
    { args: { c: 3 }, parameters: { layout: 'centered' }, argTypes: { a: { control: 'range' } } },
  ]);
  assert.deepEqual(story.composed.args, { a: 1, b: { y: 2 }, c: 3 });
  assert.deepEqual(story.composed.parameters, {
    layout: 'centered',
    docs: { a: 1, b: 2, list: [2] },
  });
  assert.deepEqual(story.composed.argTypes, { a: { control: 'range', description: 'A' } });
});

test('a story starts with dev and test, a tag is taken away with !tag, and the last word counts', () => {
  assert.deepEqual(compose([{}, {}]).composed.tags, ['dev', 'test']);
  assert.deepEqual(compose([{ tags: ['autodocs'] }, { tags: ['!test', 'play'] }]).composed.tags, [
    'dev',
    'autodocs',
    'play',
  ]);
  assert.deepEqual(compose([{ tags: ['!test'] }, { tags: ['test'] }]).composed.tags, [
    'dev',
    'test',
  ]);
});

test('a parameter that is undefined changes nothing; every item of a list is mapped', () => {
  const story = compose([
    { parameters: { layout: 'centered' } },
    {
      parameters: { layout: undefined },
      args: { icons: ['star', 'none'] },
      argTypes: { icons: { mapping: { star: '★' } } },
    },
  ]);
  assert.equal(story.composed.parameters.layout, 'centered');
  assert.deepEqual(story.args({}, {}), { icons: ['★', 'none'] });
});

test('globals: the initial ones, then the page, then the story own', () => {
  const story = compose([
    { initialGlobals: { theme: 'light', locale: 'en' }, globals: { ignored: true } },
    { globals: { theme: 'dark' } },
    {},
  ]);
  assert.deepEqual(story.globals({ theme: 'blue', locale: 'nl' }), { theme: 'dark', locale: 'nl' });
  assert.deepEqual(story.composed.globals, { theme: 'dark' });
});

test('overrides go on top of the story own args; a marker is not a value; a mapping is applied last', () => {
  const onClick = () => {};
  const story = compose([
    {},
    {
      args: { onClick, size: 'small', icon: 'none' },
      argTypes: { icon: { options: ['none', 'star'], mapping: { star: '★' } } },
    },
  ]);
  assert.deepEqual(story.args({ size: 'large', onClick: { $fn: 'onClick' }, icon: 'star' }, {}), {
    onClick,
    size: 'large',
    icon: '★',
  });
  assert.deepEqual(story.args({}, {}), { onClick, size: 'small', icon: 'none' });
});

test('an arg whose condition does not hold is not there', () => {
  const story = compose([
    {},
    {
      args: { advanced: false, depth: 3, dark: 'x' },
      argTypes: {
        depth: { if: { arg: 'advanced' } },
        dark: { if: { global: 'theme', eq: 'dark' } },
      },
    },
  ]);
  assert.deepEqual(story.args({}, { theme: 'light' }), { advanced: false });
  assert.deepEqual(story.args({ advanced: true }, { theme: 'dark' }), {
    advanced: true,
    depth: 3,
    dark: 'x',
  });
});

test('loaders: level after level, one level together; beforeEach: in order, with its cleanups handed over', async () => {
  const order: string[] = [];
  const wait =
    (name: string, ms: number, result = {}) =>
    async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      order.push(name);
      return result;
    };
  const story = compose([
    {
      loaders: [wait('preview slow', 20, { a: 1, b: 1 }), wait('preview fast', 1)],
      beforeEach: () => void order.push('before preview'),
    },
    { loaders: wait('meta', 1, { b: 2 }), beforeEach: [() => () => order.push('cleanup meta')] },
    {
      loaders: [wait('story', 1, { c: 3 })],
      beforeEach: async () => () => order.push('cleanup story'),
      play: () => {},
    },
  ]);
  const run = context();
  await story.load(run);
  assert.deepEqual(order, ['preview fast', 'preview slow', 'meta', 'story']);
  assert.deepEqual(run.loaded, { a: 1, b: 2, c: 3 });

  const cleanups: (() => unknown)[] = [];
  await story.beforeEach(run, cleanups);
  assert.equal(order.at(-1), 'before preview');
  for (const cleanup of cleanups.reverse()) cleanup();
  assert.deepEqual(order.slice(-2), ['cleanup story', 'cleanup meta']);
  assert.equal(typeof story.play, 'function');
});

test('a run that was told to stop starts no further step', async () => {
  const abort = new AbortController();
  let ran = 0;
  const story = compose([
    { loaders: [() => void abort.abort()] },
    { loaders: [() => void ran++], beforeEach: () => void ran++ },
  ]);
  const run = { ...context(), abortSignal: abort.signal };
  await story.load(run);
  await story.beforeEach(run, []);
  assert.equal(ran, 0);
});

test('afterEach: the story own first, then its meta, then the preview; every hook runs, and the first error counts', async () => {
  const order: string[] = [];
  const story = compose([
    { afterEach: () => void order.push('preview') },
    {
      afterEach: [
        () => void order.push('meta 1'),
        () => {
          order.push('meta 2');
          throw new Error('meta 2');
        },
      ],
    },
    {
      afterEach: () => {
        order.push('story');
        throw new Error('story');
      },
    },
  ]);
  await assert.rejects(
    runAfterEach([...story.afterEach.test, ...story.afterEach.rest], context()),
    /^Error: story$/,
  );
  assert.deepEqual(order, ['story', 'meta 2', 'meta 1', 'preview']);
  assert.deepEqual(compose([{ beforeEach: () => {} }, {}]).afterEach, { test: [], rest: [] });
});

test('the test of a story: its play function, and its afterEach hooks that take a tool', () => {
  const check = ({ parameters }: StoryContext) => parameters;
  const asserts = ({ expect }: PlayContext) => expect;
  const plain = () => {};
  // No tool is taken: nothing of the test API is loaded, and the story has no steps.
  assert.deepEqual(compose([{ afterEach: check }, { afterEach: plain }, {}]).afterEach, {
    test: [],
    rest: [plain, check],
  });
  assert.equal(compose([{ afterEach: check }, {}]).tested, false);
  // A hook that takes a tool is the test, wherever it is declared. The others run after it, in their order.
  const story = compose(
    [{ afterEach: check }, { afterEach: asserts }, { afterEach: plain }, {}],
    2,
  );
  assert.deepEqual(story.afterEach, { test: [asserts], rest: [plain, check] });
  assert.equal(story.tested, true);
  // So an addon's check is after the test also when an addon listed before it tests something.
  assert.deepEqual(compose([{ afterEach: asserts }, { afterEach: check }, {}], 2).afterEach, {
    test: [asserts],
    rest: [check],
  });
  // A hook that takes its context whole may use any tool.
  const whole = (context: PlayContext) => context;
  assert.deepEqual(compose([{ afterEach: whole }, {}]).afterEach, { test: [whole], rest: [] });
  assert.equal(compose([{}, { play: async () => {} }]).tested, true);
  assert.equal(compose([{}, {}]).tested, false);
});

test('addons are the outermost levels: the preview file goes over them, and both are the project', () => {
  const story = compose(
    [
      {
        parameters: { a11y: { test: 'todo' }, addon: true },
        initialGlobals: { outline: false },
        globals: { ignored: true },
        tags: ['addon'],
      },
      {
        parameters: { a11y: { test: 'error' } },
        initialGlobals: { theme: 'light' },
        globalTypes: { theme: { description: 'Theme' } },
      },
      { globals: { theme: 'dark' } },
      {},
    ],
    2,
  );
  assert.deepEqual(story.composed.parameters, { a11y: { test: 'error' }, addon: true });
  assert.deepEqual(story.globals({ outline: true }), { outline: true, theme: 'dark' });
  assert.deepEqual(story.composed.globals, { theme: 'dark' });
  assert.deepEqual(story.composed.tags, ['dev', 'test', 'addon']);
});

test('a play function that takes mount shows the story itself; the innermost play function counts', () => {
  assert.equal(compose([{}, { play: async ({ mount }) => void mount }]).mountsItself, true);
  assert.equal(
    compose([
      {},
      { play: async ({ mount }) => void mount },
      { play: async ({ canvas }) => void canvas },
    ]).mountsItself,
    false,
  );
  assert.equal(compose([{}, {}]).mountsItself, false);
});

test('a spy among the args is named after its arg, and a run starts with it never called', async () => {
  let cleared = 0;
  const spy = Object.assign(() => {}, {
    _isMockFunction: true,
    mockName: (name: string) => void (spy.named = name),
    mockClear: () => void cleared++,
    named: '',
  });
  const story = compose([{}, { args: { onSave: spy, label: 'Save' } }]);
  assert.equal(spy.named, 'onSave');
  await story.beforeEach(context(), []);
  assert.equal(cleared, 1);
});

test('a story names its preview file: the same object for every story made with it, with or without addons', () => {
  const addon = { parameters: { a11y: {} } };
  const preview = { parameters: { layout: 'padded' as const } };
  const other = { parameters: { layout: 'padded' as const } };
  assert.equal(compose([addon, preview, { args: { a: 1 } }, {}], 2).preview, preview);
  assert.equal(
    compose([addon, preview, {}], 2).preview,
    compose([addon, preview, { args: { b: 2 } }], 2).preview,
  );
  assert.notEqual(compose([preview, {}]).preview, compose([other, {}]).preview);
});
