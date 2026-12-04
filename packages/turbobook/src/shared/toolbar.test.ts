// What a global of the core's two tools stands for, against the options of a story's parameters.
import assert from 'node:assert/strict';

import { test } from 'vitest';

import { compact, mergeParameters, resolveBackground, resolveViewport } from './toolbar.ts';

test("a background is a key of the options; without options Storybook's two; a key they do not have is unknown", () => {
  assert.equal(resolveBackground(undefined, { value: 'dark' }).option?.value, '#333');
  const brand = { options: { brand: { name: 'Brand', value: '#ff4785' } } };
  assert.deepEqual(resolveBackground(brand, { value: 'brand', grid: true }), {
    options: brand.options,
    key: 'brand',
    option: { name: 'Brand', value: '#ff4785' },
    unknown: false,
    grid: true,
  });
  assert.equal(resolveBackground(brand, { value: 'dark' }).unknown, true);
  // The session holds none: the project's own, which is no option.
  assert.equal(resolveBackground(brand, undefined).unknown, false);
});

test('a viewport is a key of the options, or a size as Storybook writes it in a link; rotated, its sides change places', () => {
  assert.deepEqual(resolveViewport(undefined, { value: 'mobile1' }).size, {
    width: 320,
    height: 568,
  });
  assert.deepEqual(resolveViewport(undefined, { value: 'mobile1', isRotated: true }).size, {
    width: 568,
    height: 320,
  });
  assert.deepEqual(resolveViewport(undefined, { value: '600-400' }).size, {
    width: 600,
    height: 400,
  });
  const kindle = {
    options: { kindle: { name: 'Kindle', styles: { width: '600px', height: '963px' } } },
  };
  assert.deepEqual(resolveViewport(kindle, { value: 'kindle' }).size, { width: 600, height: 963 });
  assert.equal(resolveViewport(kindle, { value: 'mobile1' }).unknown, true);
  // A size in another unit cannot size a frame in pixels.
  const fluid = { options: { full: { name: 'Full', styles: { width: '100%', height: '100%' } } } };
  assert.equal(resolveViewport(fluid, { value: 'full' }).size, undefined);
});

test('parameters merge as in Storybook: an object key by key, anything else in the place of what was there', () => {
  assert.deepEqual(
    mergeParameters(
      { backgrounds: { options: { light: { name: 'Light', value: '#fff' } } } },
      { backgrounds: { options: { dark: { name: 'Dark', value: '#000' } } } },
      { backgrounds: { disable: true } },
    ),
    {
      backgrounds: {
        options: {
          light: { name: 'Light', value: '#fff' },
          dark: { name: 'Dark', value: '#000' },
        },
        disable: true,
      },
    },
  );
  assert.equal(mergeParameters(undefined, undefined), undefined);
});

test('a global that says nothing is no global; a switch that is off is said where the project starts it on', () => {
  assert.equal(compact({ value: undefined, grid: false }), undefined);
  assert.deepEqual(compact({ value: 'dark', grid: false }), { value: 'dark' });
  assert.deepEqual(compact({ value: undefined, grid: false }, { grid: true }), { grid: false });
});
