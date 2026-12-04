import assert from 'node:assert/strict';
import { test } from 'node:test';

import { declare } from './declared.ts';

const globals = (tools: { global: string }[]) => tools.map((tool) => tool.global);

test('the toolbar is the built-in tools, then the addons’, then the project’s', () => {
  const { tools } = declare([{ global: 'outline', title: 'Outline' }], { tools: [{ global: 'theme', title: 'Theme' }] });
  assert.deepEqual(globals(tools), ['zoom', 'grid', 'background', 'viewport', 'outline', 'theme']);
});

test('a tool for a global that has one takes its place', () => {
  const own = { global: 'background', title: 'Brand colours', items: [{ value: 'hotpink', title: 'Pink' }] };
  const { tools } = declare([], { tools: [own] });
  assert.deepEqual(globals(tools), ['zoom', 'grid', 'background', 'viewport']);
  assert.equal(tools[2], own);
});

test('the project’s initial globals go on top of the built-in ones', () => {
  assert.deepEqual(declare([], {}).initialGlobals, { zoom: 1 });
  assert.deepEqual(declare([], { initialGlobals: { theme: 'light', zoom: 2 } }).initialGlobals, { zoom: 2, theme: 'light' });
});
