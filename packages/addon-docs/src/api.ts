// Runs on the server: a docs page as data, complete. A page is a list of parts (`DocsPart`): the
// split made them from an MDX file, and a generated page is the list below. Here every block
// becomes what it shows. Nothing the author wrote is executed for it, and no story runs: a story's
// height is what the server's browser measured, when it has.
import { controlsOf } from 'turbobook-addon-controls/rows';
import { inlineStoryId, isInline } from 'turbobook/contracts';
import { createApi, everyDocsPage, missing, type BlockProp, type DocsEntry, type DocsPart, type ImportRef, type Prop, type ServerApi, type StoryEntry } from 'turbobook/server';

/** A story in a frame. `height` is how tall it is, if the server's browser has run it. */
export type DocsStory = { id: string; name: string; height?: number };
/** What the page draws. A block is one of these, or several: every story of `<Stories>` is a heading and a canvas. */
export type ArticlePart =
  /** What Markdown stands for, as the split made it: the one HTML the page takes as it is. */
  | { type: 'prose'; html: string }
  /** A heading a block makes of a name: text, which the page draws. */
  | { type: 'heading'; level: 1 | 2 | 3; text: string; id?: string }
  /** A story in its frame and nothing around it: `<Story>`, and a piece of the author's own JSX. */
  | { type: 'frame'; story: DocsStory }
  /** A story in its frame, with a link to its own page and, under it, the story as it is written (`code`), open or not. */
  | { type: 'canvas'; story: DocsStory; code?: string; open?: boolean }
  | { type: 'source'; code: string }
  | { type: 'controls'; storyId: string; controls: ReturnType<typeof controlsOf> & { props: Prop[] } }
  | { type: 'props'; props: Prop[] }
  | { type: 'problem'; message: string };

/** The page a component gets when nobody wrote one: the same blocks, as an MDX file would list them. */
const GENERATED: DocsPart[] = [
  ...['Title', 'Description', 'Primary', 'Controls'].map((name): DocsPart => ({ type: 'block', name, props: {}, line: 0 })),
  { type: 'block', name: 'Stories', props: { includePrimary: false }, line: 0 },
];

type Context = {
  turbobook: ServerApi;
  page: DocsEntry;
  /** The stories a page can show: those of the sidebar. */
  stories: StoryEntry[];
};
type Props = Record<string, BlockProp>;

const problem = (message: string): ArticlePart[] => [{ type: 'problem', message }];
/**
 * The one place a story becomes a frame of the page: its own story, or a piece of the author's
 * JSX. The story is asked for, and not read off the list: the page is then asked again when the
 * story changes, for its height and for how it is written.
 */
const frame = async ({ turbobook }: Context, entry: StoryEntry) => {
  const story = await turbobook.story(entry.id);
  const height = story?.reports['core/height']?.value as { height: number } | undefined;
  return { story: { id: entry.id, name: entry.name, height: height?.height } satisfies DocsStory, code: (story ?? entry).code };
};
const canvas = async (context: Context, entry: StoryEntry, more: { name?: string; open?: boolean; code?: boolean } = {}): Promise<ArticlePart> => {
  const { story, code } = await frame(context, entry);
  return { type: 'canvas', story: { ...story, ...(more.name !== undefined && { name: more.name }) }, ...(more.code !== false && { code }), ...(more.open && { open: true }) };
};

const storiesOf = ({ stories, page }: Context, componentId = page.of) => stories.filter((story) => story.componentId === componentId);
/** The story a block names with `of`, or without it the first story of the page's component. */
const storyOf = (context: Context, { of }: Props) => (of === undefined ? storiesOf(context)[0] : context.stories.find((story) => story.id === (of as { $story?: string } | null)?.$story));
/** The component a block names with `of`: its own, a story's, or that of a story file. Without `of`, the page's. */
const componentOf = (context: Context, { of }: Props) => {
  const { $story, $stories, $import } = (of ?? { $stories: context.page.of }) as { $story?: string; $stories?: string } & Partial<ImportRef>;
  if ($import) return { file: $import.file, exportName: $import.name, name: $import.name };
  return ($story ? context.stories.find((story) => story.id === $story) : storiesOf(context, $stories)[0])?.component;
};
/** What a block says when `of` is not there and the page has no component to fall back on, or when `of` names nothing. */
const pageless = (name: string, shows: string) => problem(`<${name}> shows ${shows} of the page's component, and this page is not a component's. Give it \`of\`, or the page a \`<Meta of>\`.`);
const noStory = (name: string, { of }: Props) => (of === undefined ? pageless(name, 'a story') : problem(`<${name} of> does not name a story of the project.`));

/** What each block shows. The names are those of `blocks.ts`, which an MDX file imports them from: one that is missing here does not compile. */
const BLOCKS = {
  Meta: () => [],
  Title: ({ page }) => [{ type: 'heading', level: 1, text: page.title.split('/').at(-1)! }],
  async Description(context, props) {
    const story = (props.of as { $story?: string } | undefined)?.$story !== undefined ? storyOf(context, props) : undefined;
    const component = story ? undefined : componentOf(context, props);
    const text = story?.description ?? (component && (await context.turbobook.component(component))?.description);
    return text ? [{ type: 'prose', html: await context.turbobook.markdown(text) }] : [];
  },
  async Primary(context) {
    const [story] = storiesOf(context);
    return story ? [await canvas(context, story, { name: '' })] : noStory('Primary', {});
  },
  async Canvas(context, props) {
    const story = storyOf(context, props);
    return story ? [await canvas(context, story, { open: props.sourceState === 'shown', code: props.sourceState !== 'none' })] : noStory('Canvas', props);
  },
  async Story(context, props) {
    const story = storyOf(context, props);
    return story ? [{ type: 'frame', story: (await frame(context, story)).story }] : noStory('Story', props);
  },
  async Source(context, props) {
    if (typeof props.code === 'string') return [{ type: 'source', code: props.code }];
    const story = storyOf(context, props);
    const code = story && (await frame(context, story)).code;
    return code ? [{ type: 'source', code }] : noStory('Source', props);
  },
  async Controls(context, props) {
    const entry = storyOf(context, props);
    const story = entry && (await context.turbobook.story(entry.id));
    if (!story) return noStory('Controls', props);
    const component = story.component && (await context.turbobook.component(story.component));
    const found = component?.props ?? [];
    return [{ type: 'controls', storyId: story.id, controls: { ...controlsOf(found, story.prepared), props: found } }];
  },
  async ArgTypes(context, props) {
    if (props.of === undefined && !context.page.of) return pageless('ArgTypes', 'the props');
    const component = componentOf(context, props);
    return [{ type: 'props', props: (component && (await context.turbobook.component(component))?.props) ?? [] }];
  },
  async Stories(context, { title = 'Stories', includePrimary = true }) {
    const stories = storiesOf(context).slice(includePrimary ? 0 : 1);
    if (stories.length === 0) return [];
    const each = await Promise.all(
      stories.map(async (story): Promise<ArticlePart[]> => [
        { type: 'heading', level: 3, text: story.name, id: story.id },
        ...(story.description ? [{ type: 'prose' as const, html: await context.turbobook.markdown(story.description) }] : []),
        await canvas(context, story),
      ]),
    );
    return [{ type: 'heading', level: 2, text: typeof title === 'string' ? title : 'Stories' }, ...each.flat()];
  },
} satisfies Record<keyof typeof import('./blocks.ts'), (context: Context, props: Props) => ArticlePart[] | Promise<ArticlePart[]>>;

export default createApi().get('/docs/:docsId', everyDocsPage, async (c) => {
  const turbobook = c.var.turbobook;
  const page = await turbobook.docs(c.req.param('docsId'));
  if (!page) return c.json(missing(`There is no docs page "${c.req.param('docsId')}".`), 404);
  const { entries } = await turbobook.index();
  const all = [...entries.values()].filter((entry) => entry.type === 'story');
  const context: Context = { turbobook, page, stories: all.filter((story) => !isInline(story)) };

  const parts = await Promise.all(
    (page.parts ?? GENERATED).map(async (part): Promise<ArticlePart[]> => {
      if (part.type === 'prose' || part.type === 'problem') return [part];
      if (part.type === 'inline') {
        const story = all.find((story) => story.id === inlineStoryId(page.id, part.n));
        return story ? [{ type: 'frame', story: (await frame(context, story)).story }] : [];
      }
      // A name is the author's: only a block's own name is one (`<Blocks.constructor />` is not).
      return Object.hasOwn(BLOCKS, part.name) ? BLOCKS[part.name as keyof typeof BLOCKS](context, part.props) : problem(`<${part.name}> on line ${part.line}: there is no such block.`);
    }),
  );
  return c.json({ title: page.title, parts: parts.flat() });
});
