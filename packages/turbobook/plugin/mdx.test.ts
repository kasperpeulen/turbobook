// The split of an MDX file, rule by rule: what goes to the manager as data, and what is left as
// the module of a story page.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { test } from 'vitest';

import { markdown, splitMdx } from './mdx.ts';
import { buildIndex } from './story-index.ts';

const BLOCKS = '/addon/blocks.ts';
/** Imports resolve to a file next to the page, and the blocks module to the addon's. */
const resolve = async (source: string, importer: string) =>
  source === 'docs/blocks' ? BLOCKS : path.resolve(path.dirname(importer), source);
const MANAGER = '/project/.turbobook/manager.tsx';
const MODULES = { blocks: BLOCKS, components: { [MANAGER]: '.turbobook/manager.tsx' } };
const split = (source: string) =>
  splitMdx(source, '/project/src/Page.mdx', { modules: MODULES, resolve });

const HEAD = `import { Canvas, Meta } from 'docs/blocks';
import * as ButtonStories from './Button.stories';
import { Button } from './Button';
`;

test('Markdown is prose, as HTML, and neighbouring Markdown is one part', async () => {
  const { parts, inline, code } = await split(`# Title\n\nSome **bold** text.\n\n- one\n- two\n`);
  // A heading has an id made of its text, and an anchor to it.
  assert.deepEqual(parts, [
    {
      type: 'prose',
      html: '<h1 id="title"><a class="turbobook-anchor" aria-hidden="true" tabindex="-1" href="#title"></a>Title</h1>\n<p>Some <strong>bold</strong> text.</p>\n<ul>\n<li>one</li>\n<li>two</li>\n</ul>',
    },
  ]);
  assert.deepEqual(inline, []);
  // Nothing of the prose is in the module of a story page.
  assert.doesNotMatch(code, /Title|bold/);
});

test('Markdown is GitHub’s: a table, a task list and an alert, in a page and in a text', async () => {
  const source = `| A | B |\n| --- | --- |\n| \`one\` | two |\n\n- [x] done\n\n> [!WARNING]\n> Not **solved**.\n\n> Just a quote.\n`;
  const { parts } = await split(source);
  const html = parts[0].type === 'prose' ? parts[0].html : '';
  assert.match(html, /<table>\n<thead>[^]*<td><code>one<\/code><\/td>/);
  assert.match(html, /<input type="checkbox" checked disabled>/);
  assert.match(
    html,
    /<div class="markdown-alert markdown-alert-warning"><p class="markdown-alert-title"><svg[^]*<\/svg>Warning<\/p><p>Not <strong>solved<\/strong>\.<\/p>/,
  );
  assert.match(html, /<blockquote>\n<p>Just a quote/);
  assert.equal(await markdown(source), html);
});

test('an element from a blocks module is a block, with its props as data', async () => {
  const { parts } = await split(
    `${HEAD}\n<Meta title="Guides/Start" />\n\n<Canvas of={ButtonStories.Primary} sourceState="shown" open count={-2} list={['a', { b: true }]} />\n`,
  );
  assert.deepEqual(parts, [
    { type: 'block', name: 'Meta', props: { title: 'Guides/Start' }, line: 5 },
    {
      type: 'block',
      name: 'Canvas',
      props: {
        of: { $import: { file: '/project/src/Button.stories', name: 'Primary' } },
        sourceState: 'shown',
        open: true,
        count: -2,
        list: ['a', { b: true }],
      },
      line: 7,
    },
  ]);
});

test('a prop names what the file imports: a module whole, or a component', async () => {
  const { parts } = await split(`${HEAD}\n<Canvas of={ButtonStories} component={Button} />\n`);
  assert.deepEqual(parts[0].type === 'block' && parts[0].props, {
    of: { $import: { file: '/project/src/Button.stories', name: '*' } },
    component: { $import: { file: '/project/src/Button', name: 'Button' } },
  });
});

test('a blocks module imported whole, and a block under another name', async () => {
  const { parts } = await split(
    `import * as Blocks from 'docs/blocks';\nimport { Canvas as Shown } from 'docs/blocks';\n\n<Blocks.Title />\n\n<Shown />\n`,
  );
  assert.deepEqual(
    parts.map((part) => part.type === 'block' && part.name),
    ['Title', 'Canvas'],
  );
});

test('any other JSX is the author’s own: an inline story, and neighbours are one', async () => {
  const { parts, inline, code } = await split(
    `${HEAD}\nexport const sizes = ['small', 'large'];\n\nBefore.\n\n<div>\n  <Button label="One" />\n</div>\n\n{sizes.map((size) => <Button key={size} size={size} />)}\n\nBetween.\n\n<Button label="Two" />\n`,
  );
  assert.deepEqual(
    parts.map((part) => (part.type === 'inline' ? part.n : part.type)),
    ['prose', 1, 'prose', 2],
  );
  assert.deepEqual(inline, [9, 17]);
  // The module of a story page: the file's own imports and exports, and a component per piece.
  assert.match(code, /import \{Button\} from '.\/Button'/);
  assert.match(code, /export const sizes/);
  assert.match(code, /const __inline1 = \(\) =>/);
  assert.match(code, /const __inline2 = \(\) =>/);
  assert.match(code, /sizes\.map/);
  // The blocks are not for a story page: their import is gone.
  assert.doesNotMatch(code, /docs\/blocks/);
  assert.doesNotMatch(code, /Before|Between/);
});

test('JSX in a sentence takes the paragraph with it, with a warning, and what Markdown made there is marked', async () => {
  const { parts, warnings, code } = await split(
    `${HEAD}\nA sentence with <Button label="x" /> in *it*.\n`,
  );
  assert.deepEqual(parts, [{ type: 'inline', n: 1 }]);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /line 5/);
  assert.match(code, /className: "turbobook-md"/);
});

test('HTML that is written out is prose, where Markdown could have said it, and the author’s own where it could not', async () => {
  // MDX has no HTML, only JSX: this is how an author writes a line break, a key, a fold.
  const { parts, inline, warnings } = await split(
    `Press <kbd>Enter</kbd>,<br />then wait.\n\n<details open>\n  <summary>More</summary>\n\n  Some *text*.\n</details>\n\n<img src="https://example.com/a.png" alt="A" />\n`,
  );
  assert.deepEqual(parts, [
    {
      type: 'prose',
      html: '<p>Press <kbd>Enter</kbd>,<br>then wait.</p>\n<details open><summary>More</summary><p>Some <em>text</em>.</p></details>\n<img src="https://example.com/a.png" alt="A">',
    },
  ]);
  assert.deepEqual(inline, []);
  assert.deepEqual(warnings, []);
  // What the sanitiser would change is not Markdown's to say: a script, a style, a class, a prop that is code, a component inside.
  const theirs = [
    `<script>alert(1)</script>`,
    `<div style="color: red">Red</div>`,
    `<div className="mine">Mine</div>`,
    // A class Markdown gives a code block, and classes of the manager's own next to it.
    `<code className="language-js fixed inset-0">x</code>`,
    `<div onClick="alert(1)">Click</div>`,
    `<div id="main">Named</div>`,
    `<details open={true}>Open</details>`,
    `<a href="javascript:alert(1)">Click</a>`,
    `<div>\n  <Button />\n</div>`,
  ];
  for (const source of theirs)
    assert.deepEqual(
      (await split(`${HEAD}\n${source}\n`)).parts,
      [{ type: 'inline', n: 1 }],
      source,
    );
  // An attribute with a name every object has does not break the file.
  assert.deepEqual(
    (
      await split(
        `<span title="Cascading Style Sheets">CSS</span>\n\n<div constructor="x">Odd</div>\n`,
      )
    ).parts,
    [
      { type: 'prose', html: '<span title="Cascading Style Sheets">CSS</span>' },
      { type: 'inline', n: 1 },
    ],
  );
  // In a sentence that is the author's own, written-out HTML is docs text like the Markdown around it, and its class stays the word it was.
  assert.match(
    (await split(`${HEAD}\nUse <code className="language-js">x</code> and <Button />.\n`)).code,
    /className: "language-js turbobook-md"/,
  );
});

test('a comment is no part of the page, wherever it stands, and neither is module code', async () => {
  const { parts, inline, warnings } = await split(
    `{/* A note for whoever edits this. */}\n\nexport const a = 1;\n\nText {/* and one in a sentence */}here.\n`,
  );
  assert.deepEqual(parts, [{ type: 'prose', html: '<p>Text here.</p>' }]);
  assert.deepEqual(inline, []);
  assert.deepEqual(warnings, []);
});

test('a link that would run script is not a link in the manager', async () => {
  const { parts } = await split(
    `[safe](https://storybook.js.org) and [not](javascript:alert(1))\n\n\`\`\`tsx\nconst a = 1;\n\`\`\`\n`,
  );
  const [{ html }] = parts as { html: string }[];
  assert.match(html, /^<p><a href="https:\/\/storybook.js.org">safe<\/a> and <a>not<\/a><\/p>\n/);
  // Code is coloured on the server, light and dark.
  assert.match(
    html,
    /<pre class="shiki shiki-themes github-light github-dark"[^>]*><code><span class="line"><span style="color:light-dark\(#D73A49, #F97583\);[^"]*">const<\/span>/,
  );
});

test('a block inside the author’s JSX, in a sentence or in a list is a problem, said where it is', async () => {
  const places = [
    `<div>\n  <Canvas of={ButtonStories.Primary} />\n</div>`,
    `Look: <Canvas of={ButtonStories.Primary} />`,
    `- <Canvas of={ButtonStories.Primary} />`,
    // In an expression, in a prop, and in a component of the author's own.
    `{[1].map((n) => <Canvas key={n} of={ButtonStories.Primary} />)}`,
    `<Button icon={<Canvas of={ButtonStories.Primary} />} />`,
    `export const Mine = () => <Canvas of={ButtonStories.Primary} />;`,
  ];
  for (const source of places) {
    const { parts, inline } = await split(`${HEAD}\n${source}\n`);
    assert.equal(parts.length, 1);
    assert.equal(parts[0].type, 'problem');
    assert.match(
      parts[0].type === 'problem' ? parts[0].message : '',
      /<Canvas> on line \d is inside something else/,
    );
    assert.deepEqual(inline, []);
  }
});

test('a name that only reads like a block is none: a property, a prop, a part of a component of the author’s', async () => {
  const head = `import { Canvas, Title, Primary, Source } from 'docs/blocks';\nimport { Card, theme } from './mine';\nimport { Canvas as Mine } from './mine';\n\nexport const labels = { Title: 'Hello', [Source]: 1 };\nexport class Shelf { Title() {} }\n`;
  for (const source of [
    `<Card color={theme.Primary} />`,
    `{theme.Title}`,
    `<Card options={{ Source: 'x' }} />`,
    `{theme.open && <Card.Title>Hello</Card.Title>}`,
    `<Card Title="x" />`,
    `<Mine />`,
  ]) {
    const { parts } = await split(`${head}\n${source}\n`);
    // The one problem is the export that does use a block, as a computed key.
    assert.deepEqual(
      parts.map((part) => part.type),
      ['problem', 'inline'],
      source,
    );
    assert.match(parts[0].type === 'problem' ? parts[0].message : '', /<Source> on line 5/);
  }
});

test('a block whose prop is not data, or that has something inside it, is a problem', async () => {
  const messages = async (source: string) =>
    (await split(`${HEAD}\n${source}\n`)).parts.map((part) =>
      part.type === 'problem' ? part.message : part.type,
    );
  assert.match(
    (await messages(`<Canvas of={ButtonStories.Primary} height={2 * 100} />`))[0],
    /its prop `height` is `2 \* 100`/,
  );
  assert.match((await messages(`<Canvas of={pick()} />`))[0], /its prop `of` is `pick\(\)`/);
  assert.match((await messages(`<Canvas {...ButtonStories} />`))[0], /its props are spread/);
  assert.match(
    (await messages(`<Canvas>\n  <Button />\n</Canvas>`))[0],
    /it has something inside it/,
  );
});

// ───────────────────────────── docs components of the manager ─────────────────────────────

const OWN = `import { Canvas } from 'docs/blocks';
import { Callout, Tabs } from '../.turbobook/manager.tsx';
import * as Docs from '../.turbobook/manager.tsx';
import * as ButtonStories from './Button.stories';
import { Button } from './Button';
`;

test('an element from the manager file is a component of the manager, with its props and its children as parts', async () => {
  const { parts, inline, code } = await split(
    `${OWN}\n<Callout tone="warning" open count={-1} items={['a']}>\n  Use a link to go somewhere. **A button does something.**\n\n  <Canvas of={ButtonStories.Primary} />\n\n  <Button label="Mine" />\n</Callout>\n`,
  );
  assert.deepEqual(parts, [
    {
      type: 'component',
      module: '.turbobook/manager.tsx',
      name: 'Callout',
      props: { tone: 'warning', open: true, count: -1, items: ['a'] },
      children: [
        {
          type: 'prose',
          html: '<p>Use a link to go somewhere. <strong>A button does something.</strong></p>',
        },
        {
          type: 'block',
          name: 'Canvas',
          props: { of: { $import: { file: '/project/src/Button.stories', name: 'Primary' } } },
          line: 10,
        },
        // The app's JSX inside it is a frame of its own.
        { type: 'inline', n: 1 },
      ],
      line: 7,
    },
  ]);
  assert.deepEqual(inline, [12]);
  // The manager file is not for a story page: its import is gone, and the piece inside the component is a story.
  assert.doesNotMatch(code, /turbobook\/manager/);
  assert.match(code, /const __inline1 = \(\) =>/);
});

test('a component on one line holds text, a part of a module imported whole is named by its path, and components nest', async () => {
  const { parts } = await split(
    `${OWN}\n<Callout>Use a **link** to go.</Callout>\n\n<Tabs>\n  <Docs.Tabs.Tab title="One">\n    First\n  </Docs.Tabs.Tab>\n</Tabs>\n`,
  );
  assert.deepEqual(parts, [
    {
      type: 'component',
      module: '.turbobook/manager.tsx',
      name: 'Callout',
      props: {},
      children: [{ type: 'prose', html: 'Use a <strong>link</strong> to go.' }],
      line: 7,
    },
    {
      type: 'component',
      module: '.turbobook/manager.tsx',
      name: 'Tabs',
      props: {},
      children: [
        {
          type: 'component',
          module: '.turbobook/manager.tsx',
          name: 'Tabs.Tab',
          props: { title: 'One' },
          children: [{ type: 'prose', html: '<p>First</p>' }],
          line: 10,
        },
      ],
      line: 9,
    },
  ]);
});

test('neighbouring pieces of app JSX are one frame within a list, and never across a component', async () => {
  const { parts } = await split(
    `${OWN}\n<Button label="A" />\n\n<Callout>\n  <Button label="B" />\n</Callout>\n\n<Button label="C" />\n`,
  );
  assert.deepEqual(
    parts.map((part) => (part.type === 'component' ? part.children : part)),
    [{ type: 'inline', n: 1 }, [{ type: 'inline', n: 2 }], { type: 'inline', n: 3 }],
  );
});

test('what cannot cross to a component is said where it stands: a function, a story, a spread, a sentence', async () => {
  const message = async (source: string) => {
    const [part] = (await split(`${OWN}\n${source}\n`)).parts;
    return part.type === 'problem' ? part.message : part.type;
  };
  assert.match(
    await message(`<Callout onClick={() => alert(1)}>x</Callout>`),
    /<Callout> on line 7: its prop `onClick` is `\(\) => alert\(1\)`, which is not a literal\. A docs component is given data: a story goes inside it, as a <Canvas>\./,
  );
  assert.match(
    await message(`<Callout of={ButtonStories.Primary} />`),
    /its prop `of` is `ButtonStories.Primary`, which is not a literal/,
  );
  assert.match(await message(`<Callout {...{ tone: 'x' }} />`), /its props are spread/);
  assert.match(
    await message(`A sentence with <Callout>x</Callout> in it.`),
    /<Callout> on line 7 is inside something else/,
  );
  assert.match(
    await message(`<div>\n  <Callout>x</Callout>\n</div>`),
    /<Callout> on line 8 is inside something else/,
  );
});

test('a docs component imported from its own file, and not from the manager file, is said: it would be a frame', async () => {
  const [part] = (
    await split(`import { Callout } from '../.turbobook/Callout.tsx';\n\n<Callout>x</Callout>\n`)
  ).parts;
  assert.deepEqual(part, {
    type: 'problem',
    message: `<Callout> on line 3 comes from .turbobook/Callout.tsx, which the manager does not draw from. A docs component of your own is exported by the project's manager file, and a page imports it from there.`,
  });
});

test('a block holds text: words, a string, or a file the page imports', async () => {
  const { parts } = await split(
    `import { Markdown, Subtitle } from 'docs/blocks';\nimport readme from './README.md?raw';\n\n<Subtitle>A button, for **one** thing</Subtitle>\n\n<Markdown>\n{\`# Hello\`}\n</Markdown>\n\n<Markdown>{readme}</Markdown>\n`,
  );
  assert.deepEqual(
    parts.map((part) => part.type === 'block' && part.props.children),
    [
      'A button, for one thing',
      '# Hello',
      { $import: { file: '/project/src/README.md', name: 'default' } },
    ],
  );
});

test('Markdown on its own: a doc comment becomes HTML, and HTML written in it is left out', async () => {
  assert.equal(
    await markdown(
      'A `Button` for **one** thing, see [this](javascript:alert(1)).\n\n<script>alert(1)</script>',
    ),
    '<p>A <code>Button</code> for <strong>one</strong> thing, see <a>this</a>.</p>\n',
  );
});

// ───────────────────────────── in the index ─────────────────────────────

function project() {
  const root = mkdtempSync(path.join(tmpdir(), 'turbobook-mdx-'));
  mkdirSync(path.join(root, 'src'));
  const write = (file: string, text: string) => writeFileSync(path.join(root, file), text);
  write(
    'src/Button.stories.tsx',
    `const meta = preview.meta({ title: 'Example/Button', tags: ['autodocs'] });\nexport const Primary = meta.story({});\nexport const Large = meta.story({});\n`,
  );
  write(
    'src/Card.stories.tsx',
    `const meta = preview.meta({ title: 'Example/Card', tags: ['autodocs'] });\nexport const Plain = meta.story({});\n`,
  );
  const index = () =>
    buildIndex(
      root,
      ['src/**/*.stories.tsx', 'src/**/*.mdx'],
      async (source, importer) =>
        source === 'docs/blocks' ? BLOCKS : `${path.resolve(path.dirname(importer), source)}.tsx`,
      { modules: MODULES },
    );
  return { root, write, index };
}

test('a page with <Meta of> is the page of that component, in the place of a generated one', async () => {
  const { write, index } = project();
  write(
    'src/Button.mdx',
    `import { Canvas, Meta } from 'docs/blocks';\nimport * as ButtonStories from './Button.stories';\n\n<Meta of={ButtonStories} />\n\n<Canvas of={ButtonStories.Large} />\n\n<Mine />\n`,
  );
  const { entries, rows } = await index();
  const page = entries.get('example-button--docs');
  assert.equal(page?.type === 'docs' && page.of, 'example-button');
  assert.equal(page?.importPath, '/src/Button.mdx');
  // What a prop names is said in the index's own words: a story file is its component, an export of it a story.
  assert.deepEqual(page?.type === 'docs' && page.parts, [
    { type: 'block', name: 'Meta', props: { of: { $stories: 'example-button' } }, line: 4 },
    { type: 'block', name: 'Canvas', props: { of: { $story: 'example-button--large' } }, line: 6 },
    { type: 'inline', n: 1 },
  ]);
  // The author's JSX is a story of the page, which the sidebar leaves out.
  const inline = entries.get('example-button--docs-inline-1');
  assert.deepEqual(
    inline?.type === 'story' && {
      name: inline.name,
      exportName: inline.exportName,
      importPath: inline.importPath,
      tags: inline.tags,
    },
    {
      name: 'Docs inline 1',
      exportName: 'Inline1',
      importPath: '/src/Button.mdx',
      tags: ['inline'],
    },
  );
  assert.deepEqual(
    rows.map(([id]) => id),
    [
      'example',
      'example-button',
      'example-button--docs',
      'example-button--primary',
      'example-button--large',
      'example-card',
      'example-card--docs',
      'example-card--plain',
    ],
  );
  // The other component keeps the page that is generated for it, which has no parts of its own.
  const generated = entries.get('example-card--docs');
  assert.equal(generated?.type === 'docs' && generated.parts, undefined);
});

test('a page with a title of its own is a leaf of the sidebar, and one without is named after its file', async () => {
  const { write, index } = project();
  write(
    'src/Welcome.mdx',
    `import { Meta } from 'docs/blocks';\n\n<Meta title="Guides/Welcome" />\n\n# Welcome\n`,
  );
  write('src/Changelog.mdx', `# Changes\n`);
  const { entries, rows } = await index();
  assert.equal(entries.get('guides-welcome--docs')?.name, 'Welcome');
  assert.equal(entries.get('changelog--docs')?.title, 'Changelog');
  assert.deepEqual(
    rows
      .filter(([, , type]) => type === 'd' || type === 'r')
      .map(([id, name, type, depth]) => [id, name, type, depth]),
    [
      // The stories are the project's first pattern, the pages its second: a section is where the first pattern that has a page of it puts it.
      ['example', 'Example', 'r', 0],
      ['example-button--docs', 'Docs', 'd', 2],
      ['example-card--docs', 'Docs', 'd', 2],
      ['changelog--docs', 'Changelog', 'd', 0],
      ['guides', 'Guides', 'r', 0],
      ['guides-welcome--docs', 'Welcome', 'd', 1],
    ],
  );
});

test('two files that say they are one page: the first is the page, and says so', async () => {
  const { write, index } = project();
  const page = (title: string) =>
    `import { Meta } from 'docs/blocks';\n\n<Meta title="Guides/Start" />\n\n# ${title}\n\n<Mine />\n`;
  write('src/A.mdx', page('First'));
  write('src/B.mdx', page('Second'));
  const { entries, rows } = await index();
  const first = entries.get('guides-start--docs');
  assert.equal(first?.importPath, '/src/A.mdx');
  assert.deepEqual(first?.type === 'docs' && first.parts?.[0], {
    type: 'problem',
    message: 'src/B.mdx says it is this page too. A page has one file, and this is src/A.mdx.',
  });
  assert.equal(rows.filter(([id]) => id === 'guides-start--docs').length, 1);
  assert.equal(entries.get('guides-start--docs-inline-1')?.importPath, '/src/A.mdx');
});

test('<Meta of> that names one story, and not a story file, says so on the page', async () => {
  const { write, index } = project();
  write(
    'src/Button.mdx',
    `import { Meta } from 'docs/blocks';\nimport * as ButtonStories from './Button.stories';\n\n<Meta of={ButtonStories.Primary} />\n`,
  );
  const page = (await index()).entries.get('button--docs');
  assert.match(
    (page?.type === 'docs' && page.parts?.[0].type === 'problem' && page.parts[0].message) || '',
    /<Meta of> takes a story file that this file imports whole/,
  );
});

test('<Meta of> that names no story file says so on the page, also when the file is not there', async () => {
  const { root, write } = project();
  write(
    'src/Lost.mdx',
    `import { Meta } from 'docs/blocks';\nimport * as Gone from './Gone.stories';\n\n<Meta of={Gone} />\n`,
  );
  for (const [found, named] of [
    [true, 'src/Gone.stories.tsx'],
    [false, 'src/Gone.stories'],
  ] as const) {
    const resolve = async (source: string, importer: string) =>
      source === 'docs/blocks'
        ? BLOCKS
        : found
          ? `${path.resolve(path.dirname(importer), source)}.tsx`
          : undefined;
    const page = (
      await buildIndex(root, ['src/**/*.stories.tsx', 'src/**/*.mdx'], resolve, {
        modules: MODULES,
      })
    ).entries.get('lost--docs');
    assert.equal(
      page?.type === 'docs' && page.parts?.[0].type === 'problem' && page.parts[0].message,
      `<Meta of> names ${named}, and no story of the project is in that file.`,
    );
  }
});
