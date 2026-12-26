import { slug } from 'github-slugger';
import { inlineStoryId, isInline, managerHref } from 'turbobook/contracts';
import type { Encoded, Json } from 'turbobook/contracts';
import {
  createApi,
  everyDocsPage,
  missing,
  type BlockProp,
  type DocsEntry,
  type DocsPart,
  type ImportRef,
  type Prop,
  type ServerApi,
  type StoryEntry,
} from 'turbobook/server';

// Runs on the server: a docs page as data, complete. A page is a tree of parts (`DocsPart`), read
// from an MDX file or from the doc comment of a `*.docs.ts`; a generated page is the list below. Here every block
// becomes what it shows, and a docs component of the manager gets what is inside it the same way.
// Nothing the author wrote is executed for it, and no story runs: a story's height is what the
// run through Vitest measured, when it has.
import { controlsOf } from '../controls/rows.ts';

/** A story in a frame. `height` is how tall it is, if a run through Vitest has run it. */
export type DocsStory = { id: string; name: string; height?: number };
/**
 * How a story is written, to show under it. `text` is its code as it stands in its file, and `html`
 * that coloured. `jsx` is there instead of `html` when the story is its component and its args and
 * nothing else: the page then writes `<Button primary label="Go" />` itself, from the args as they
 * are now, so the code follows the controls. `args` are the story's own, as its run reported them.
 */
export type StoryCode = {
  text: string;
  html?: string;
  jsx?: { component: string; args: Record<string, Encoded> };
};
/** What the page draws. A block is one of these, or several: every story of `<Stories>` is a heading and a canvas. */
export type ArticlePart =
  /** What Markdown stands for, as the split made it: the one HTML the page takes as it is. */
  | { type: 'prose'; html: string }
  /** A heading a block makes of a name: text, which the page draws. */
  | { type: 'heading'; level: 1 | 2 | 3; text: string; id?: string }
  | { type: 'subtitle'; text: string }
  /** A story in its frame and nothing around it: `<Story>`, and a piece of the author's own JSX. */
  | { type: 'frame'; story: DocsStory; inline?: true }
  /** A story in its frame, and under it the story's code, open or not. `toolbar`: reload, zoom, and a link to its own page above it. */
  | { type: 'canvas'; story: DocsStory; code?: StoryCode; open?: boolean; toolbar?: boolean }
  | { type: 'source'; code: StoryCode; storyId?: string }
  | {
      type: 'controls';
      storyId: string;
      controls: ReturnType<typeof controlsOf> & { props: Prop[] };
    }
  | { type: 'props'; props: Prop[] }
  /** A docs component of the manager: an export of a module it links, drawn with its props and what is inside it. */
  | {
      type: 'component';
      module: string;
      name: string;
      props: Record<string, Json>;
      children: ArticlePart[];
      line: number;
    }
  | { type: 'problem'; message: string };
/** An entry of the table of contents: a heading of the page, with the id its anchor links to. */
export type TocEntry = { id: string; text: string; level: 2 | 3 };

/** The page a component gets when nobody wrote one: the same blocks, as an MDX file would list them. */
const GENERATED: DocsPart[] = [
  ...['Title', 'Subtitle', 'Description', 'Primary', 'Controls'].map((name): DocsPart => ({
    type: 'block',
    name,
    props: {},
    line: 0,
  })),
  { type: 'block', name: 'Stories', props: { includePrimary: false }, line: 0 },
];

type Context = {
  turbobook: ServerApi;
  page: DocsEntry;
  /** The stories a page can show: every one but the inline ones. */
  stories: StoryEntry[];
  /** Every docs page, which a link in prose can lead to. */
  pages: DocsEntry[];
};
type Props = Record<string, BlockProp>;

const problem = (message: string): ArticlePart[] => [{ type: 'problem', message }];
/**
 * The one place a story becomes a frame of the page: its own story, or a piece of the author's
 * JSX. The story is asked for, and not read off the list: the page is then asked again when the
 * story changes, for its height and for how it is written.
 */
const frame = async ({ turbobook }: Context, entry: StoryEntry, { withCode = true } = {}) => {
  const story = await turbobook.story(entry.id);
  const height = story?.reports['core/height']?.value as { height: number } | undefined;
  const text = (story ?? entry).code;
  const args = story?.prepared?.args;
  // A story that is its component and its args: its code is written from the args, by the page. Any other is coloured here.
  const code: StoryCode | undefined =
    !withCode || text === undefined
      ? undefined
      : entry.argsOnly && entry.component && args
        ? { text, jsx: { component: entry.component.name, args } }
        : { text, html: await turbobook.highlight(text) };
  return {
    story: { id: entry.id, name: entry.name, height: height?.height } satisfies DocsStory,
    code,
  };
};
const canvas = async (
  context: Context,
  entry: StoryEntry,
  more: { name?: string; open?: boolean; code?: boolean; toolbar?: boolean } = {},
): Promise<ArticlePart> => {
  const { story, code } = await frame(context, entry, { withCode: more.code !== false });
  return {
    type: 'canvas',
    story: { ...story, ...(more.name !== undefined && { name: more.name }) },
    ...(more.code !== false && code && { code }),
    ...(more.open && { open: true }),
    ...(more.toolbar && { toolbar: true }),
  };
};

const storiesOf = ({ stories, page }: Context, componentId = page.of) =>
  stories.filter((story) => story.componentId === componentId);
/**
 * The stories a page lists, as Storybook's `Stories` block does: when a story of the component
 * asks for a docs page (`autodocs`), those that ask, so `!autodocs` leaves one off. Otherwise all.
 */
const listed = (context: Context) => {
  const all = storiesOf(context);
  const asking = all.filter((story) => story.tags.includes('autodocs'));
  return asking.length > 0 ? asking : all;
};
/** The story a page is about: on a generated page the first it lists, on a written one the first of its component. */
const primaryOf = (context: Context) =>
  context.page.parts === undefined ? listed(context)[0] : storiesOf(context)[0];
/** The story a block names with `of`, or without it the page's primary story. */
const storyOf = (context: Context, { of }: Props) =>
  of === undefined
    ? primaryOf(context)
    : context.stories.find((story) => story.id === (of as { $story?: string } | null)?.$story);
/** The component a block names with `of`: its own, a story's, or that of a story file. Without `of`, the page's. */
const componentOf = (context: Context, { of }: Props) => {
  const { $story, $stories, $import } = (of ?? { $stories: context.page.of }) as {
    $story?: string;
    $stories?: string;
  } & Partial<ImportRef>;
  if ($import) return { file: $import.file, exportName: $import.name, name: $import.name };
  return (
    $story ? context.stories.find((story) => story.id === $story) : storiesOf(context, $stories)[0]
  )?.component;
};
/** What a block says when `of` is not there and the page has no component to fall back on, or when `of` names nothing. */
const pageless = (name: string, shows: string) =>
  problem(
    `<${name}> shows ${shows} of the page's component, and this page is not a component's. Give it \`of\`, or the page a \`<Meta of>\`.`,
  );
const noStory = (name: string, { of }: Props) =>
  of === undefined
    ? pageless(name, 'a story')
    : problem(`<${name} of> does not name a story of the project.`);

/** Text written with the indentation of the file it stands in, as `<Markdown>` gets it, without that indentation. */
const dedent = (text: string) => {
  const lines = text.replace(/^\n+|\s+$/g, '').split('\n');
  const indent = Math.min(
    ...lines.filter((line) => line.trim()).map((line) => /^\s*/.exec(line)![0].length),
  );
  return lines.map((line) => line.slice(indent)).join('\n');
};

/** What each block shows. The names are those of `blocks.ts`, which an MDX file imports them from: one that is missing here does not compile. */
const BLOCKS = {
  Meta: () => [],
  Title: ({ page }, { children }) => [
    {
      type: 'heading',
      level: 1,
      text: typeof children === 'string' ? children : page.title.split('/').at(-1)!,
    },
  ],
  /** What it holds, or the meta's `parameters.docs.subtitle`: of the page's component, or of the story file `of` names. */
  Subtitle(context, props) {
    if (typeof props.children === 'string') return [{ type: 'subtitle', text: props.children }];
    const { $stories } = (props.of ?? {}) as { $stories?: string };
    if (props.of !== undefined && $stories === undefined)
      return problem('<Subtitle of> takes a story file that the page imports whole.');
    const subtitle = storiesOf(context, $stories ?? context.page.of).find(
      (story) => story.subtitle,
    )?.subtitle;
    return subtitle ? [{ type: 'subtitle', text: subtitle }] : [];
  },
  async Description(context, props) {
    const story =
      (props.of as { $story?: string } | undefined)?.$story !== undefined
        ? storyOf(context, props)
        : undefined;
    const component = story ? undefined : componentOf(context, props);
    const text =
      story?.description ??
      (component && (await context.turbobook.component(component))?.description);
    return text ? [{ type: 'prose', html: await context.turbobook.markdown(text) }] : [];
  },
  /** Markdown it holds as a string, or that of a file the page imports (`import readme from './README.md?raw'`). */
  async Markdown({ turbobook }, { children }) {
    const imported = (children as Partial<ImportRef> | undefined)?.$import;
    // A file imported whole, as text: not an export of a module of code, which would be read as its source.
    if (imported && (imported.name !== 'default' || /\.[cm]?[jt]sx?$/.test(imported.file)))
      return problem(
        `<Markdown> holds a file imported as text (\`import readme from './README.md?raw'\`), and \`${imported.name}\` of ${imported.file.split('/').at(-1)} is not one.`,
      );
    const file = imported?.file;
    const text =
      typeof children === 'string'
        ? children
        : file && (await turbobook.text(file).catch(() => undefined));
    if (text === undefined)
      return problem(
        file
          ? `<Markdown> could not read ${file}.`
          : '<Markdown> holds Markdown: a string, or a file the page imports.',
      );
    return [{ type: 'prose', html: await turbobook.markdown(dedent(text)) }];
  },
  async Primary(context) {
    const story = primaryOf(context);
    return story
      ? [await canvas(context, story, { name: '', toolbar: true })]
      : noStory('Primary', {});
  },
  async Canvas(context, props) {
    const story = storyOf(context, props);
    return story
      ? [
          await canvas(context, story, {
            open: props.sourceState === 'shown',
            code: props.sourceState !== 'none',
            toolbar: props.withToolbar === true,
          }),
        ]
      : noStory('Canvas', props);
  },
  async Story(context, props) {
    const story = storyOf(context, props);
    return story
      ? [{ type: 'frame', story: (await frame(context, story, { withCode: false })).story }]
      : noStory('Story', props);
  },
  async Source(context, props) {
    if (typeof props.code === 'string')
      return [
        {
          type: 'source',
          code: {
            text: props.code,
            html: await context.turbobook.highlight(
              props.code,
              typeof props.language === 'string' ? props.language : undefined,
            ),
          },
        },
      ];
    const story = storyOf(context, props);
    const code = story && (await frame(context, story)).code;
    return code ? [{ type: 'source', code, storyId: story.id }] : noStory('Source', props);
  },
  async Controls(context, props) {
    const entry = storyOf(context, props);
    const story = entry && (await context.turbobook.story(entry.id));
    if (!story) return noStory('Controls', props);
    const component = story.component && (await context.turbobook.component(story.component));
    const found = component?.props ?? [];
    return [
      {
        type: 'controls',
        storyId: story.id,
        controls: { ...controlsOf(found, story.prepared), props: found },
      },
    ];
  },
  async ArgTypes(context, props) {
    if (props.of === undefined && !context.page.of) return pageless('ArgTypes', 'the props');
    const component = componentOf(context, props);
    return [
      {
        type: 'props',
        props: (component && (await context.turbobook.component(component))?.props) ?? [],
      },
    ];
  },
  async Stories(context, { title = 'Stories', includePrimary = true }) {
    const primary = primaryOf(context);
    const stories = listed(context).filter((story) => includePrimary || story !== primary);
    if (stories.length === 0) return [];
    const each = await Promise.all(
      stories.map(async (story): Promise<ArticlePart[]> => [
        // Storybook's anchor for a story on a docs page.
        { type: 'heading', level: 3, text: story.name, id: `anchor--${story.id}` },
        ...(story.description
          ? [{ type: 'prose' as const, html: await context.turbobook.markdown(story.description) }]
          : []),
        await canvas(context, story),
      ]),
    );
    const text = typeof title === 'string' ? title : 'Stories';
    // Its id is made as a heading of Markdown gets one: of its text.
    return [{ type: 'heading', level: 2, text, id: slug(text) }, ...each.flat()];
  },
} satisfies Record<
  keyof typeof import('./blocks.ts'),
  (context: Context, props: Props) => ArticlePart[] | Promise<ArticlePart[]>
>;

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
/**
 * Where a link in prose leads: to a story, or for a file imported whole to its docs page, and
 * without one to its first story. `name` is what the link says when its author gave it no words.
 */
const targetOf = ({ stories, pages }: Context, of: BlockProp) => {
  const { $story, $stories } = (of ?? {}) as { $story?: string; $stories?: string };
  const page = $stories !== undefined && pages.find((page) => page.id === `${$stories}--docs`);
  if (page)
    return {
      place: { kind: 'docs' as const, docsId: page.id },
      name: page.title.split('/').at(-1)!,
    };
  const story = stories.find((story) =>
    $story !== undefined ? story.id === $story : story.componentId === $stories,
  );
  return (
    story && { place: { kind: 'story' as const, storyId: story.id, args: {} }, name: story.name }
  );
};
/** Prose, with its links to what the file names. One that leads nowhere is said after it. */
const prose = (
  context: Context,
  { html, links = [] }: Extract<DocsPart, { type: 'prose' }>,
): ArticlePart[] => {
  const problems: ArticlePart[] = [];
  const linked = html.replace(
    /<a data-link="(\d+)">([^<]*)<\/a>/g,
    (_, n: string, words: string) => {
      const { of, name, line } = links[Number(n)];
      const target = targetOf(context, of);
      if (target)
        return `<a href="${escapeHtml(managerHref(context.turbobook.base, { ...target.place, globals: {} }))}">${words || escapeHtml(target.name)}</a>`;
      problems.push(
        ...problem(
          `{@link ${name}} on line ${line} leads nowhere: it names no story of the project, and no file with stories or a docs page.`,
        ),
      );
      return words || `<code>${escapeHtml(name)}</code>`;
    },
  );
  return [{ type: 'prose', html: linked }, ...problems];
};

/** The parts of a list, each made what it shows: a block by its server half, a component with what is inside it. */
const article = (context: Context, all: StoryEntry[], parts: DocsPart[]): Promise<ArticlePart[]> =>
  Promise.all(
    parts.map(async (part): Promise<ArticlePart[]> => {
      switch (part.type) {
        case 'prose':
          return prose(context, part);
        case 'problem':
          return [part];
        case 'inline': {
          const story = all.find((story) => story.id === inlineStoryId(context.page.id, part.n));
          return story
            ? [
                {
                  type: 'frame',
                  story: (await frame(context, story, { withCode: false })).story,
                  inline: true,
                },
              ]
            : [];
        }
        case 'component':
          return [{ ...part, children: await article(context, all, part.children) }];
        case 'block':
          // A name is the author's: only a block's own name is one (`<Blocks.constructor />` is not).
          if (!Object.hasOwn(BLOCKS, part.name))
            return problem(`<${part.name}> on line ${part.line}: there is no such block.`);
          return (await BLOCKS[part.name as keyof typeof BLOCKS](context, part.props)).map((made) =>
            made.type === 'problem'
              ? { ...made, message: `Line ${part.line}: ${made.message}` }
              : made,
          );
      }
    }),
  ).then((parts) => parts.flat());

/**
 * Every heading's id once on the page. Markdown's are unique within its file (`rehype-slug`), but a
 * page also has the Markdown of its blocks and the headings blocks make: a later heading with an id
 * that is taken gets `-1`, `-2`, as `rehype-slug` does within a file. Its anchor follows it.
 */
function uniqueIds(parts: ArticlePart[], taken = new Set<string>()): ArticlePart[] {
  const fresh = (id: string) => {
    let next = id;
    for (let n = 1; taken.has(next); n++) next = `${id}-${n}`;
    taken.add(next);
    return next;
  };
  return parts.map((part) => {
    if (part.type === 'heading' && part.id) return { ...part, id: fresh(part.id) };
    if (part.type === 'component') return { ...part, children: uniqueIds(part.children, taken) };
    if (part.type !== 'prose') return part;
    return {
      ...part,
      html: part.html.replace(
        /<h([1-6]) id="([^"]+)"><a class="turbobook-anchor"([^>]*) href="#\2">/g,
        (_, level: string, id: string, rest: string) => {
          const next = fresh(id);
          return `<h${level} id="${next}"><a class="turbobook-anchor"${rest} href="#${next}">`;
        },
      ),
    };
  });
}

/** The text of a heading's HTML, as `hast-util-to-html` writes it: references by name and by number. */
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const textOfHtml = (html: string) =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(
      /&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi,
      (whole, hex?: string, decimal?: string, name?: string) =>
        hex
          ? String.fromCodePoint(parseInt(hex, 16))
          : decimal
            ? String.fromCodePoint(Number(decimal))
            : (NAMED[name!] ?? whole),
    );
/**
 * The table of contents: every heading of the second and third level, in the order of the page,
 * those of docs components included. A heading in prose is read off the HTML the split made, which
 * gives each one its id; one a block makes has its id from the block.
 */
const contentsOf = (parts: ArticlePart[]): TocEntry[] =>
  parts.flatMap((part): TocEntry[] => {
    if (part.type === 'heading')
      return part.id && part.level > 1
        ? [{ id: part.id, text: part.text, level: part.level as 2 | 3 }]
        : [];
    if (part.type === 'component') return contentsOf(part.children);
    if (part.type !== 'prose') return [];
    return [...part.html.matchAll(/<h([23]) id="([^"]+)">([\s\S]*?)<\/h\1>/g)].map(
      ([, level, id, inner]) => ({ id, level: Number(level) as 2 | 3, text: textOfHtml(inner) }),
    );
  });

export default createApi().get('/docs/:docsId', everyDocsPage, async (c) => {
  const turbobook = c.var.turbobook;
  const page = await turbobook.docs(c.req.param('docsId'));
  if (!page) return c.json(missing(`There is no docs page "${c.req.param('docsId')}".`), 404);
  const { entries } = await turbobook.index();
  const all = [...entries.values()].filter((entry) => entry.type === 'story');
  const context: Context = {
    turbobook,
    page,
    stories: all.filter((story) => !isInline(story)),
    pages: [...entries.values()].filter((entry) => entry.type === 'docs'),
  };
  const parts = uniqueIds(await article(context, all, page.parts ?? GENERATED));
  return c.json({ title: page.title, parts, toc: contentsOf(parts) });
});
