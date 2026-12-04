import assert from 'node:assert/strict';
import { test } from 'node:test';

import { missingHalves } from './preview-halves.ts';

const halves = [
  { addon: 'sb-addon-a11y', file: '/repo/packages/addon-a11y/src/preview.ts' },
  { addon: '../local/addon.ts', file: '/repo/local/preview.ts' },
];
const resolve = async (source: string) => {
  if (source === 'broken') throw new Error('It does not resolve.');
  return { 'sb-addon-a11y/preview': '/repo/packages/addon-a11y/src/preview.ts', '../../local/preview': '/repo/local/preview.ts?v=1' }[source];
};
const missing = async (code: string) => (await missingHalves(code, halves, resolve)).map((half) => half.addon);

test('a half the preview file imports is not missing, however it is imported', async () => {
  assert.deepEqual(await missing(`import a11y from 'sb-addon-a11y/preview';\nimport local from "../../local/preview";\nimport { definePreview } from 'sb/react';`), []);
  assert.deepEqual(await missing(`import 'sb-addon-a11y/preview';\nconst local = await import('../../local/preview');`), []);
  assert.deepEqual(await missing(`export { default as a11y } from 'sb-addon-a11y/preview';\nimport local from '../../local/preview'`), []);
});

test('a half that is not imported is missing, also when another import does not resolve', async () => {
  assert.deepEqual(await missing(`import { definePreview } from 'sb/react';\nimport 'broken';`), ['sb-addon-a11y', '../local/addon.ts']);
  assert.deepEqual(await missing(`import a11y from 'sb-addon-a11y/preview';`), ['../local/addon.ts']);
  // A name in a comment or a string is no import.
  assert.deepEqual(await missing(`// sb-addon-a11y/preview\nimport local from '../../local/preview';`), ['sb-addon-a11y']);
});

test('without halves nothing is resolved', async () => {
  assert.deepEqual(await missingHalves(`import 'broken';`, [], () => Promise.reject(new Error('asked'))), []);
});
