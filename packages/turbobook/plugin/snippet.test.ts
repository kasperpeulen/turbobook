// A story's code as one expression: the JSX, or the function when it takes something.
import assert from 'node:assert/strict';

import { test } from 'vitest';

import { expressionOf, formatted, NARROW, WIDE } from './snippet.ts';

test('a story that takes nothing and is one piece of JSX is that JSX', () => {
  assert.deepEqual(expressionOf('const Primary = () => <Button primary label="Go" />;'), {
    code: '<Button primary label="Go" />',
    jsx: true,
  });
  // Over several lines, it starts at the margin.
  assert.deepEqual(
    expressionOf(
      "const LoggedIn = () => (\n  <Header\n    onLogin={fn()}\n    user={{\n      name: 'Jane Doe',\n    }}\n  />\n);",
    ),
    {
      code: "<Header\n  onLogin={fn()}\n  user={{\n    name: 'Jane Doe',\n  }}\n/>",
      jsx: true,
    },
  );
  assert.deepEqual(expressionOf('const Two = () => <><A /><B /></>;'), {
    code: '<><A /><B /></>',
    jsx: true,
  });
});

test('a story that takes its args, or does more than return JSX, is the function', () => {
  assert.deepEqual(
    expressionOf(
      'const Sizes = (args) => (\n  <div>\n    {SIZES.map((size) => (\n      <Button key={size} {...args} size={size} />\n    ))}\n  </div>\n);',
    ),
    {
      code: '(args) => (\n  <div>\n    {SIZES.map((size) => (\n      <Button key={size} {...args} size={size} />\n    ))}\n  </div>\n)',
      jsx: false,
    },
  );
  assert.deepEqual(
    expressionOf('const Counter = () => {\n  const [n] = useState(0);\n  return <b>{n}</b>;\n};'),
    { code: '() => {\n  const [n] = useState(0);\n  return <b>{n}</b>;\n}', jsx: false },
  );
  assert.deepEqual(expressionOf('function Counter() {\n  return <b />;\n}\n'), {
    code: 'function Counter() {\n  return <b />;\n}',
    jsx: false,
  });
});

test('what is no declaration of one story is nothing', () => {
  assert.equal(expressionOf('const A = 1;\nconst B = 2;'), undefined);
  assert.equal(expressionOf('const A = <<<'), undefined);
  assert.equal(expressionOf(''), undefined);
});

test('code is laid out by the formatter, as wide as it is asked, and stays an expression', async () => {
  const code = `<Button onClick={fn()} primary size="large" label={labels['save']} />`;
  // The project's own settings count: here its quotes.
  assert.equal(
    await formatted(code, WIDE, { singleQuote: true }),
    `<Button onClick={fn()} primary size="large" label={labels['save']} />`,
  );
  assert.equal(
    await formatted(code, WIDE),
    `<Button onClick={fn()} primary size="large" label={labels["save"]} />`,
  );
  assert.equal(
    await formatted(code, NARROW, { singleQuote: true }),
    `<Button\n  onClick={fn()}\n  primary\n  size="large"\n  label={labels['save']}\n/>`,
  );
  // A function is one too. The width a project formats its files at is not the width of this code.
  assert.equal(
    await formatted('(args) => <Button {...args} />', WIDE, { printWidth: 10 }),
    '(args) => <Button {...args} />',
  );
  // A project without semicolons: the code does not start with one.
  assert.equal(await formatted('<Button />', WIDE, { semi: false }), '<Button />');
  // What the formatter cannot read stays as it is.
  assert.equal(await formatted('<Button', WIDE), '<Button');
});
