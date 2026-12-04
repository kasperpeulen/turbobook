import assert from 'node:assert/strict';
import { test } from 'vitest';

import { missingHalves } from './preview-halves.ts';

const halves = [
  { addon: 'turbobook-addon-a11y', file: '/repo/packages/addon-a11y/src/preview.ts' },
  { addon: '../local/addon.ts', file: '/repo/local/preview.ts' },
];
const resolve = async (source: string) => {
  if (source === 'broken') throw new Error('It does not resolve.');
  return { 'turbobook-addon-a11y/preview': '/repo/packages/addon-a11y/src/preview.ts', '../../local/preview': '/repo/local/preview.ts?v=1' }[source];
};
const missing = async (code: string, file = '/repo/host/.turbobook/preview.tsx') => (await missingHalves(file, code, halves, resolve)).map((half) => half.addon);

test('a half the preview file imports is not missing, however it is imported', async () => {
  assert.deepEqual(await missing(`import a11y from 'turbobook-addon-a11y/preview';\nimport local from "../../local/preview";\nimport { definePreview } from '@turbobook/react';\nexport default definePreview({ addons: [a11y, local], decorators: [(Story) => <div><Story /></div>] });`), []);
  assert.deepEqual(await missing(`import 'turbobook-addon-a11y/preview';\nexport { default as local } from '../../local/preview';`), []);
  assert.deepEqual(await missing(`export * from 'turbobook-addon-a11y/preview';\nimport * as local from '../../local/preview';\nconst typed: string = 'x';`, '/repo/host/.turbobook/preview.ts'), []);
});

test('a half that is not imported is missing, also when another import does not resolve', async () => {
  assert.deepEqual(await missing(`import { definePreview } from '@turbobook/react';\nimport 'broken';`), ['turbobook-addon-a11y', '../local/addon.ts']);
  assert.deepEqual(await missing(`import a11y from 'turbobook-addon-a11y/preview';`), ['../local/addon.ts']);
});

test('an import that is commented out, or only text, is no import', async () => {
  assert.deepEqual(await missing(`// import a11y from 'turbobook-addon-a11y/preview';\n/* import local from '../../local/preview'; */\nimport { definePreview } from '@turbobook/react';`), ['turbobook-addon-a11y', '../local/addon.ts']);
  assert.deepEqual(await missing(`const hint = "import a11y from 'turbobook-addon-a11y/preview'";\nimport local from '../../local/preview';`), ['turbobook-addon-a11y']);
});

test('without halves nothing is parsed or resolved', async () => {
  assert.deepEqual(await missingHalves('/repo/preview.tsx', `this is ( not code`, [], () => Promise.reject(new Error('asked'))), []);
});
