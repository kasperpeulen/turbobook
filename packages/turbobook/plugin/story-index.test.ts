// The order of the sidebar, against story files on disk. Nothing of a story runs.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';

import { buildIndex } from './story-index.ts';

const story = (title: string) => `import preview from './preview';\nconst meta = preview.meta({ title: '${title}' });\nexport const Default = meta.story();\n`;

function project(t: TestContext, files: Record<string, string>) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'turbobook-index-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  }
  return async (patterns: string[]) => (await buildIndex(root, patterns, async () => undefined)).rows.map(([id]) => id);
}

const FILES = {
  'app/Button.stories.tsx': story('Example/Button'),
  'app/Zebra.stories.tsx': story('Animals/Zebra'),
  'kit/ui/Input.stories.tsx': story('Kit/Input'),
  'kit/Shell.stories.tsx': story('Shell/Toolbar'),
  'kit/Brand.stories.tsx': story('Shell/Brand'),
};

test('the sections come in the order of the patterns; the sections of one pattern, and what is in a section, by name', async (t) => {
  const rows = await project(t, FILES);
  assert.deepEqual(await rows(['kit/**/*.stories.tsx', 'app/**/*.stories.tsx']), [
    ...['kit', 'kit-input', 'kit-input--default'],
    ...['shell', 'shell-brand', 'shell-brand--default', 'shell-toolbar', 'shell-toolbar--default'],
    ...['animals', 'animals-zebra', 'animals-zebra--default'],
    ...['example', 'example-button', 'example-button--default'],
  ]);
});

test('a file belongs to the first pattern that names it, so a narrower pattern puts its section first', async (t) => {
  const rows = await project(t, FILES);
  const ids = await rows(['kit/ui/*.stories.tsx', '**/*.stories.tsx']);
  assert.deepEqual(ids.filter((id) => !id.includes('-')), ['kit', 'animals', 'example', 'shell']);
  assert.equal(ids.filter((id) => id === 'kit-input--default').length, 1);
});

test('a section that two patterns have stories of is one section, at the place of the first', async (t) => {
  const rows = await project(t, { ...FILES, 'app/Late.stories.tsx': story('Shell/Late') });
  const ids = await rows(['kit/**/*.stories.tsx', 'app/**/*.stories.tsx']);
  assert.deepEqual(ids.filter((id) => !id.includes('--') && id.startsWith('shell')), ['shell', 'shell-brand', 'shell-late', 'shell-toolbar']);
});
