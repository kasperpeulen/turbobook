// What an edited story is run with: the file's own imports, its text, and where its stories stand.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { onTestFinished, test } from 'vitest';

import { editId, loadEdit } from './edit.ts';

const SOURCE = `import { fn } from 'turbobook/test';
import React, { useState, type FC } from 'react';
import preview from '../.turbobook/preview';
import { Button, ButtonProps } from './Button';
import * as icons from './icons';
import './button.css';

type Props = ButtonProps & { as?: FC };
const meta = preview.meta({ component: Button, args: { onClick: fn() } });

export const Primary = meta.story({ args: { primary: true } });

/** Counts. */
export const Counter = meta.story({
  render: () => {
    const [count] = useState(0);
    return <Button>{count}<icons.Plus /></Button>;
  },
});
`;

async function edit(name: string, source: string, jsx?: string) {
  const root = mkdtempSync(path.join(tmpdir(), 'turbobook-edit-'));
  onTestFinished(() => rmSync(root, { recursive: true }));
  const file = path.join(root, name);
  writeFileSync(file, source);
  return (await loadEdit(editId(file)!, { root, jsx }))!.code;
}

test('every import of the file is an import of this module, under the name the file imports it from', async () => {
  const code = await edit('Button.stories.tsx', SOURCE, 'react');
  // A name that is only a type is no export of its module: `ButtonProps` and `FC` are not asked for.
  assert.match(code, /import \{ "fn" as \$0 \} from "turbobook\/test";/);
  assert.match(code, /import \{ "default" as \$1 \} from "react";/);
  assert.match(code, /import \{ "useState" as \$2 \} from "react";/);
  assert.match(code, /import \{ "Button" as \$4 \} from ".\/Button";/);
  assert.match(code, /import \* as \$5 from ".\/icons";/);
  assert.match(code, /import ".\/button.css";/);
  assert.doesNotMatch(code, /ButtonProps" as|"FC" as/);
  // What JSX is compiled to is the renderer's, and the file does not write it.
  assert.match(code, /import \* as \$jsx from "react\/jsx-runtime";/);
  assert.match(code, /"react": \{ __esModule: true, "default": \$1, "useState": \$2 \},/);
  assert.match(code, /".\/icons": \{ __esModule: true, \.\.\.\$5 \},/);
  assert.match(code, /".\/button.css": \{ __esModule: true,\s+\},/);
  assert.match(code, /"react\/jsx-runtime": \{ __esModule: true, \.\.\.\$jsx \},/);
  assert.match(code, /export const jsx = "react";/);
});

test('a story stands where its whole statement does, and the text is the file as it is', async () => {
  const code = await edit('Button.stories.tsx', SOURCE, 'react');
  const ranges = JSON.parse(/export const ranges = (.*);/.exec(code)![1]) as Record<
    string,
    [number, number]
  >;
  assert.deepEqual(Object.keys(ranges), ['Primary', 'Counter']);
  assert.equal(
    SOURCE.slice(...ranges.Primary),
    'export const Primary = meta.story({ args: { primary: true } });',
  );
  assert.ok(SOURCE.slice(...ranges.Counter).startsWith('export const Counter = meta.story({'));
  assert.ok(code.includes(`export const source = ${JSON.stringify(SOURCE)};`));
  assert.ok(code.includes('export const file = "/Button.stories.tsx";'));
});

test('a file without JSX asks for no JSX runtime, and a docs page has nothing to edit', async () => {
  const code = await edit(
    'Button.stories.ts',
    `import preview from './preview';\nconst meta = preview.meta({});\nexport const A = meta.story({});\n`,
    'react',
  );
  assert.doesNotMatch(code, /jsx-runtime/);
  assert.match(code, /export const jsx = undefined;/);
  assert.equal(editId('/src/Intro.mdx'), undefined);
});
