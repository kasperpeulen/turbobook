// What an edited story is run with: what its file imports, said by the file's own module, and the
// file's text with where its stories stand.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { onTestFinished, test } from 'vitest';

import { editExport, editId, loadEdit } from './edit.ts';

/** A story file once it is JavaScript: its types are gone, and with them the imports that were only types. */
const COMPILED = `import { fn } from 'turbobook/test';
import React, { useState } from 'react';
import preview from '../.turbobook/preview';
import { Button as Knob } from './Button';
import * as icons from './icons';
import './button.css';
export { labels } from './fixtures';
export * from './more';
const meta = preview.meta({ component: Knob, args: { onClick: fn() } });
export const Primary = meta.story({});
`;

test('a story file says what it imports, by the names it imports it from and with its own bindings', () => {
  const added = editExport(COMPILED, {
    name: '@turbobook/react',
    runtime: '/project/node_modules/@turbobook/react/src/jsx-runtime.ts',
  });
  // Every name is the binding the file itself has: no module is imported that the file does not import.
  assert.match(added, /"turbobook\/test": module\(\{ "fn": fn \}\),/);
  assert.match(added, /"react": module\(\{ "default": React, "useState": useState \}\),/);
  assert.match(added, /"\.\.\/\.turbobook\/preview": module\(\{ "default": preview \}\),/);
  assert.match(added, /"\.\/Button": module\(\{ "Button": Knob \}\),/);
  assert.match(added, /"\.\/icons": module\(\{ \.\.\.icons \}\),/);
  assert.match(added, /"\.\/button\.css": module\(\{ {2}\}\),/);
  // What the file hands on from another module is given a name here.
  assert.match(added, /import \{ "labels" as __turbobookFrom0 \} from "\.\/fixtures";/);
  assert.match(added, /"\.\/fixtures": module\(\{ "labels": __turbobookFrom0 \}\),/);
  assert.match(added, /import \* as __turbobookFrom1 from "\.\/more";/);
  // What JSX is compiled to is the renderer's, also for a file that has no JSX yet.
  // It is found from the project, by its address there.
  assert.ok(
    added.includes(
      'import * as __turbobookJsx from "/project/node_modules/@turbobook/react/src/jsx-runtime.ts";',
    ),
  );
  assert.match(added, /"@turbobook\/react\/jsx-runtime": module\(\{ \.\.\.__turbobookJsx \}\),/);
  assert.match(added, /jsx: "@turbobook\/react",/);
  // Nothing of it runs when the module loads.
  assert.match(added, /export const __turbobookEdit = \(\) => \{/);
});

test('without a JSX runtime the file says so, and asks for none', () => {
  const added = editExport(`import preview from './preview';\nexport const A = 1;\n`);
  assert.doesNotMatch(added, /jsx-runtime/);
  assert.match(added, /jsx: undefined,/);
});

test('what it adds is a module that runs, and `__esModule` is no name of a module', async () => {
  // The same shape, with modules Node has.
  const added = editExport(`import * as os from 'node:os';\nimport path from 'node:path';\n`);
  const url = `data:text/javascript,${encodeURIComponent(`import * as os from 'node:os';\nimport path from 'node:path';\n${added}`)}`;
  const { __turbobookEdit } = (await import(url)) as {
    __turbobookEdit: () => { imports: Record<string, Record<string, unknown>> };
  };
  const { imports } = __turbobookEdit();
  assert.equal(imports['node:path'].default, path);
  assert.equal(imports['node:path'].__esModule, true);
  assert.equal(Object.keys(imports['node:os']).includes('__esModule'), false);
  assert.equal(imports['node:os'].tmpdir, tmpdir);
});

test('the text of a file, and a story stands where its whole statement does', async () => {
  const source = `import preview from './preview';\n\nconst meta = preview.meta({});\n\n/** Counts. */\nexport const Counter = meta.story({\n  render: () => <button>0</button>,\n});\n\nexport const Other = meta.story({});\n`;
  const root = mkdtempSync(path.join(tmpdir(), 'turbobook-edit-'));
  onTestFinished(() => rmSync(root, { recursive: true }));
  const file = path.join(root, 'Button.stories.tsx');
  writeFileSync(file, source);
  const code = await loadEdit(file, root);
  const ranges = JSON.parse(/export const ranges = (.*);/.exec(code)![1]) as Record<
    string,
    [number, number]
  >;
  assert.deepEqual(Object.keys(ranges), ['Counter', 'Other']);
  assert.equal(
    source.slice(...ranges.Counter),
    'export const Counter = meta.story({\n  render: () => <button>0</button>,\n});',
  );
  assert.ok(code.includes(`export const source = ${JSON.stringify(source)};`));
  assert.ok(code.includes('export const file = "/Button.stories.tsx";'));
  // A docs page has nothing to edit.
  assert.equal(editId('/src/Intro.mdx'), undefined);
  assert.equal(editId(file), `${file}?turbobook-edit`);
});
