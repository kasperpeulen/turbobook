// What the React renderer's half in Node writes of a story file: the code of each story, by
// Storybook's own story docs. It is an internal entry of `@storybook/react`, so this says what
// Turbobook counts on it for.
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { onTestFinished, test } from 'vitest';

import react from './node.ts';

test(
  'a story written as its render alone has the code of the same story written with `render`',
  { timeout: 30_000 },
  async () => {
    const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'turbobook-react-')));
    onTestFinished(() => rmSync(root, { recursive: true, force: true }));
    const file = path.join(root, 'Toggle.stories.tsx');
    writeFileSync(
      file,
      `import preview from './preview';
import { Toggle } from './Toggle';

const meta = preview.meta({ title: 'Kit/Toggle', component: Toggle });

export const Short = meta.story(() => (
  <Toggle aria-label="Bold" defaultPressed>
    Bold
  </Toggle>
));
export const Long = meta.story({
  render: () => (
    <Toggle aria-label="Bold" defaultPressed>
      Bold
    </Toggle>
  ),
});
export const WithABody = meta.story(() => {
  const label = 'Bold';
  return <Toggle aria-label={label}>{label}</Toggle>;
});
export const OfArgs = meta.story({ args: { 'aria-label': 'Bold' } });
`,
    );
    const snippets = await react.snippets(file, 'Kit/Toggle');
    const jsx = `() => (
  <Toggle aria-label="Bold" defaultPressed>
    Bold
  </Toggle>
);`;
    assert.deepEqual(snippets, {
      'kit-toggle--short': `const Short = ${jsx}`,
      'kit-toggle--long': `const Long = ${jsx}`,
      'kit-toggle--with-a-body': `const WithABody = () => {
  const label = 'Bold';
  return <Toggle aria-label={label}>{label}</Toggle>;
};`,
      'kit-toggle--of-args': 'const OfArgs = () => <Toggle aria-label="Bold" />;',
    });
  },
);
