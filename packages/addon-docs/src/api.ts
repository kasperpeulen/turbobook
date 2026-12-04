// Runs on the server: the whole article as data. A generated page is built from a component's
// stories and its props; a hand-written page is markdown that was read as data. Either way no
// story runs here, and nothing the author wrote is executed.
import { createApi, everyDocsPage, missing, type Block, type Prop, type StoryEntry } from 'turbobook/server';

/** `height` is how tall the story is, if the server's browser has run it. The page then shows its frame at that height. */
export type DocsStory = { id: string; name: string; description?: string; height?: number };
export type DocsBlock = Exclude<Block, { type: 'story' | 'props' }> | { type: 'story'; story?: DocsStory; id: string } | { type: 'props'; props: Prop[] };

export default createApi().get('/docs/:docsId', everyDocsPage, async (c) => {
  const turbobook = c.var.turbobook;
  const { entries } = await turbobook.index();
  const page = entries.get(c.req.param('docsId'));
  if (page?.type !== 'docs') return c.json(missing(`There is no docs page "${c.req.param('docsId')}".`), 404);

  const storiesOf = (componentId: string) => [...entries.values()].filter((entry): entry is StoryEntry => entry.type === 'story' && entry.componentId === componentId);
  const toStory = async ({ id, name, description }: StoryEntry): Promise<DocsStory> => {
    const height = (await turbobook.story(id))?.reports['core/height']?.value as { height: number } | undefined;
    return { id, name, description, height: height?.height };
  };
  const componentOf = async (componentId: string) => {
    const [story] = storiesOf(componentId);
    return story?.component && turbobook.component(story.component);
  };

  if (page.blocks) {
    const blocks: DocsBlock[] = await Promise.all(
      page.blocks.map(async (block): Promise<DocsBlock> => {
        if (block.type === 'story') {
          const story = entries.get(block.id);
          return { type: 'story', id: block.id, story: story?.type === 'story' ? await toStory(story) : undefined };
        }
        if (block.type === 'props') return { type: 'props', props: (await componentOf(block.of))?.props ?? [] };
        return block;
      }),
    );
    return c.json({ title: page.title, blocks });
  }

  // The generated page: title, description, the first story, the props, then every story.
  const [component, [primary, ...rest]] = await Promise.all([componentOf(page.of!), Promise.all(storiesOf(page.of!).map(toStory))]);
  const description = component?.description;
  const blocks: DocsBlock[] = [
    { type: 'heading', level: 1, content: [page.title.split('/').at(-1)!] },
    ...(description ? [{ type: 'paragraph' as const, content: [description] }] : []),
    ...(primary ? [{ type: 'story' as const, id: primary.id, story: { ...primary, name: '', description: undefined } }] : []),
    { type: 'props', props: component?.props ?? [] },
    ...(rest.length > 0 ? [{ type: 'heading' as const, level: 2, content: ['Stories'] }] : []),
    ...rest.map((story) => ({ type: 'story' as const, id: story.id, story })),
  ];
  return c.json({ title: page.title, blocks });
});
