// Runs on the server: the whole article as data. A generated page is built from a component's
// stories and its props; a hand-written page is markdown that was read as data. Either way no
// story runs here, and nothing the author wrote is executed.
import { data, type Block, type LoaderArgs, type Prop, type StoryEntry } from 'sb/manager';

/** `height` is how tall the story is, if a browser measured it before. The page then shows its frame at that height. */
export type DocsStory = { id: string; name: string; description?: string; height?: number };
export type DocsBlock = Exclude<Block, { type: 'story' | 'props' }> | { type: 'story'; story?: DocsStory; id: string } | { type: 'props'; props: Prop[] };

export async function loader({ params, context }: LoaderArgs) {
  const { entries } = await context.index();
  const page = entries.get(params.docsId!);
  if (page?.type !== 'docs') throw data(`There is no docs page "${params.docsId}".`, { status: 404 });

  const storiesOf = (componentId: string) => [...entries.values()].filter((entry): entry is StoryEntry => entry.type === 'story' && entry.componentId === componentId);
  const toStory = ({ id, name, description }: StoryEntry): DocsStory => ({ id, name, description, height: context.height(id) });
  const propsOf = async (componentId: string) => {
    const [story] = storiesOf(componentId);
    return story?.component ? context.props(story.component) : [];
  };

  if (page.blocks) {
    const blocks: DocsBlock[] = await Promise.all(
      page.blocks.map(async (block): Promise<DocsBlock> => {
        if (block.type === 'story') {
          const story = entries.get(block.id);
          return { type: 'story', id: block.id, story: story?.type === 'story' ? toStory(story) : undefined };
        }
        if (block.type === 'props') return { type: 'props', props: await propsOf(block.of) };
        return block;
      }),
    );
    return { title: page.title, blocks };
  }

  // The generated page: title, description, the first story, the props, then every story.
  const stories = storiesOf(page.of!);
  const component = stories[0]?.component;
  const description = component ? context.description(component) : '';
  const [primary, ...rest] = stories;
  const blocks: DocsBlock[] = [
    { type: 'heading', level: 1, content: [page.title.split('/').at(-1)!] },
    ...(description ? [{ type: 'paragraph' as const, content: [description] }] : []),
    ...(primary ? [{ type: 'story' as const, id: primary.id, story: { ...toStory(primary), name: '', description: undefined } }] : []),
    { type: 'props', props: await propsOf(page.of!) },
    ...(rest.length > 0 ? [{ type: 'heading' as const, level: 2, content: ['Stories'] }] : []),
    ...rest.map((story) => ({ type: 'story' as const, id: story.id, story: toStory(story) })),
  ];
  return { title: page.title, blocks };
}

export type DocsData = Awaited<ReturnType<typeof loader>>;
