// What an edited story is run with: every name its file has at its top, said by the file's own module.
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { test } from 'vitest';

import { editExport } from './edit.ts';

/** A story file once it is JavaScript: its types are gone, and with them the imports that were only types. */
const COMPILED = `import { fn } from 'turbobook/test';
import React, { useState } from 'react';
import preview from '../.turbobook/preview';
import { Button as Knob } from './Button';
import * as icons from './icons';
import * as all from './all';
import './button.css';
const SIZES = ['sm', 'lg'], [first, { second = 2, ...rest }] = [1, {}];
const meta = preview.meta({ component: Knob, args: { onClick: fn() } });
function helper() {}
export class Model {}
export const Primary = meta.story({ args: { icon: icons.Plus, more: icons.Minus, all } });
`;

test('a story file says every name it has at its top: what it imports and what it declares', () => {
  const added = editExport(COMPILED);
  const names = /names: \{ (.*) \},\n/.exec(added)![1];
  assert.equal(
    names,
    [
      '"fn": fn',
      '"React": React',
      '"useState": useState',
      '"preview": preview',
      // By the name the file gives it, which is the name its code uses.
      '"Knob": Knob',
      // Of a namespace the file only reads names off, those names: a build can drop the rest of that module, as before.
      '"icons": { "Plus": icons["Plus"], "Minus": icons["Minus"] }',
      // Used as a value, a namespace is whole already.
      '"all": all',
      '"SIZES": SIZES',
      '"first": first',
      '"second": second',
      '"rest": rest',
      '"meta": meta',
      '"helper": helper',
      '"Model": Model',
      '"Primary": Primary',
    ].join(', '),
  );
  // Nothing of it runs when the module loads, and it imports nothing by itself.
  assert.match(added, /export const __turbobookEdit = async \(\) => \(\{/);
  assert.doesNotMatch(added, /^import /m);
  assert.match(added, /jsx: undefined,/);
});

test('the JSX runtime is found where the project has it, and asked for when a story is edited', () => {
  const added = editExport(COMPILED, '/project/node_modules/@turbobook/react/src/jsx-runtime.ts');
  assert.ok(
    added.includes(
      'jsx: await import("/project/node_modules/@turbobook/react/src/jsx-runtime.ts"),',
    ),
  );
});

test('what it adds is a module that runs', async () => {
  const module = `import * as os from 'node:os';\nimport path from 'node:path';\nconst here = path.sep;\nexport const all = [os.tmpdir()];\n`;
  const url = `data:text/javascript,${encodeURIComponent(module + editExport(module))}`;
  const { __turbobookEdit } = (await import(url)) as {
    __turbobookEdit: () => Promise<{ names: Record<string, unknown>; jsx?: object }>;
  };
  const { names, jsx } = await __turbobookEdit();
  assert.deepEqual(Object.keys(names), ['os', 'path', 'here', 'all']);
  assert.equal(names.path, path);
  assert.equal((names.os as { tmpdir: unknown }).tmpdir, tmpdir);
  assert.equal(names.here, path.sep);
  assert.equal(jsx, undefined);
});
