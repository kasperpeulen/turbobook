// How Node learns a project's renderer: from the preview file's import of `definePreview`, and from nothing else.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { onTestFinished, test } from 'vitest';

import { definePreviewSource, findRenderer } from './renderer.ts';

test('the module definePreview is imported from, under whatever name the file gives it', () => {
  assert.equal(
    definePreviewSource(
      'preview.tsx',
      `import a11y from 'a11y/preview';\nimport { definePreview } from '@turbobook/vue';\nexport default definePreview({ addons: [a11y] });`,
    ),
    '@turbobook/vue',
  );
  assert.equal(
    definePreviewSource(
      'preview.ts',
      `import { definePreview as make } from '../react/src/index.tsx';\nexport default make({});`,
    ),
    '../react/src/index.tsx',
  );
  assert.equal(definePreviewSource('preview.ts', `export default {};`), undefined);
});

test('the package it is in gives its half for Node as <package>/node', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'turbobook-renderer-'));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const pkg = path.join(root, 'node_modules/@turbobook/fake');
  mkdirSync(path.join(pkg, 'src'), { recursive: true });
  writeFileSync(
    path.join(pkg, 'package.json'),
    JSON.stringify({
      name: '@turbobook/fake',
      type: 'module',
      exports: { '.': './src/index.ts', './node': './node.ts' },
    }),
  );
  writeFileSync(path.join(pkg, 'src/index.ts'), 'export const definePreview = () => ({});');
  writeFileSync(
    path.join(pkg, 'node.ts'),
    `export default { component: async () => ({ description: 'from fake', props: [] }) };`,
  );
  mkdirSync(path.join(root, '.turbobook'));
  const preview = path.join(root, '.turbobook/preview.ts');
  writeFileSync(
    preview,
    `import { definePreview } from '@turbobook/fake';\nexport default definePreview({});`,
  );

  const found = await findRenderer(preview);
  assert.equal(found?.name, '@turbobook/fake');
  assert.deepEqual(await found?.node.component('Button.ts', 'Button', root), {
    description: 'from fake',
    props: [],
  });
  assert.equal(await findRenderer(undefined), undefined);
});
