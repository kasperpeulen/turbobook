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
export const Primary = meta.story({ args: { icon: icons.Plus } });
`;

test('a story file says what it imports, by the names it imports it from and with its own bindings', () => {
  const added = editExport(COMPILED, {
    name: '@turbobook/react',
    runtime: '/project/node_modules/@turbobook/react/src/jsx-runtime.ts',
  });
  // Every name is the binding the file itself has: no module is imported that the file does not import.
  assert.match(added, /"turbobook\/test": __turbobookNames\(\{ "fn": fn \}\),/);
  assert.match(added, /"react": __turbobookNames\(\{ "default": React, "useState": useState \}\),/);
  assert.match(
    added,
    /"\.\.\/\.turbobook\/preview": __turbobookNames\(\{ "default": preview \}\),/,
  );
  assert.match(added, /"\.\/Button": __turbobookNames\(\{ "Button": Knob \}\),/);
  assert.match(added, /"\.\/icons": __turbobookNames\(\{ "Plus": icons\["Plus"\] \}\),/);
  assert.match(added, /"\.\/button\.css": __turbobookNames\(\{ {2}\}\),/);
  // What the file hands on from another module is given a name here.
  assert.match(added, /import \{ "labels" as __turbobookFrom0 \} from "\.\/fixtures";/);
  assert.match(added, /"\.\/fixtures": __turbobookNames\(\{ "labels": __turbobookFrom0 \}\),/);
  assert.match(added, /import \* as __turbobookFrom1 from "\.\/more";/);
  // What JSX is compiled to is the renderer's, also for a file that has no JSX yet.
  // It is found from the project, by its address there, and asked for when a story is edited.
  assert.ok(
    added.includes(
      '"@turbobook/react/jsx-runtime": __turbobookNames({ ...(await import("/project/node_modules/@turbobook/react/src/jsx-runtime.ts")) }),',
    ),
  );
  assert.doesNotMatch(added, /import \* as __turbobookJsx/);
  assert.match(added, /jsx: "@turbobook\/react",/);
  // Nothing of it runs when the module loads.
  assert.match(added, /export const __turbobookEdit = async \(\) => \{/);
});

test('of a namespace the file only reads names off, those names are asked for, so a build can drop the rest', () => {
  const read = editExport(
    `import * as icons from './icons';\nimport * as all from './all';\nexport const A = [icons.Plus, icons.Minus, icons.Plus, Object.keys(all)];\n`,
  );
  assert.match(
    read,
    /"\.\/icons": __turbobookNames\(\{ "Plus": icons\["Plus"\], "Minus": icons\["Minus"\] \}\),/,
  );
  // Used as a value, a namespace is whole already.
  assert.match(read, /"\.\/all": __turbobookNames\(\{ \.\.\.all \}\),/);
  // A name of the file's own does not get in the way of the helper.
  const named = editExport(`import module from './module';\nexport const A = module;\n`);
  assert.match(named, /"\.\/module": __turbobookNames\(\{ "default": module \}\),/);
});

test('without a JSX runtime the file says so, and asks for none', () => {
  const added = editExport(`import preview from './preview';\nexport const A = 1;\n`);
  assert.doesNotMatch(added, /jsx-runtime/);
  assert.match(added, /jsx: undefined,/);
});

test('what it adds is a module that runs, and `__esModule` is no name of a module', async () => {
  // The same shape, with modules Node has.
  const used = `import * as os from 'node:os';\nimport path from 'node:path';\nexport const all = [os, path];\n`;
  const added = editExport(used);
  const url = `data:text/javascript,${encodeURIComponent(used + added)}`;
  const { __turbobookEdit } = (await import(url)) as {
    __turbobookEdit: () => Promise<{ imports: Record<string, Record<string, unknown>> }>;
  };
  const { imports } = await __turbobookEdit();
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
  assert.ok(code.includes('export const file = "Button.stories.tsx";'));
  // A docs page has nothing to edit.
  assert.equal(editId('/src/Intro.mdx'), undefined);
  assert.equal(editId(file), `${file}?turbobook-edit`);
});
