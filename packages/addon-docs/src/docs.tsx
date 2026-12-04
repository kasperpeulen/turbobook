import { api, read, ShareAltIcon, StoryFrame, storyPageUrl, useManager, usePageState, useParams, useSuspenseQuery, type Inline, type LoaderArgs, type Prop } from 'turbobook/manager';

import type server from './api.ts';
import type { DocsBlock, DocsStory } from './api.ts';

/** The article of a docs page, as data. */
const article = (docsId: string) => read(api<typeof server>().docs[':docsId'], { param: { docsId } });

export const loader = ({ params, context }: LoaderArgs) => context.queryClient.fetchQuery(article(params.docsId));

const Code = ({ children }: { children: string }) => <code className="border-border bg-muted text-muted-foreground rounded-sm border px-1 py-0.5 font-mono text-[12px]">{children}</code>;

function Text({ content }: { content: Inline[] }) {
  return content.map((part, i) => {
    if (typeof part === 'string') return part;
    if (part.type === 'link') {
      return (
        <a key={i} href={part.href}>
          {part.text}
        </a>
      );
    }
    if (part.type === 'code') return <code key={i}>{part.text}</code>;
    if (part.type === 'strong') return <strong key={i}>{part.text}</strong>;
    return <em key={i}>{part.text}</em>;
  });
}

/** The story's own page, with the globals of the session, as its frame has them. */
function OpenAlone({ story }: { story: DocsStory }) {
  const { basename } = useManager();
  return (
    <a className="text-muted-foreground hover:text-foreground flex size-7 items-center justify-center rounded-md" href={storyPageUrl(basename, usePageState(story.id))} target="_blank" rel="noreferrer" aria-label={`Open ${story.name || 'the story'} in a new tab`}>
      <ShareAltIcon />
    </a>
  );
}

/** A story on a docs page is the story's own page in a frame. Nothing of the story runs in the manager. */
function Story({ story, id }: { story?: DocsStory; id: string }) {
  if (!story) return <p className="text-destructive">There is no story "{id}".</p>;
  return (
    <section className="my-6" data-testid="docs-story" data-story={story.id}>
      {story.name && <h3 id={story.id}>{story.name}</h3>}
      {story.description && <p>{story.description}</p>}
      <div className="border-border bg-canvas overflow-hidden rounded-md border shadow-sm">
        <div className="border-border flex h-10 items-center justify-end border-b px-2.5">
          <OpenAlone story={story} />
        </div>
        <StoryFrame storyId={story.id} title={story.name || 'Story'} height={story.height ?? 'unknown'} className="block w-full border-0" />
      </div>
    </section>
  );
}

function PropsTable({ props }: { props: Prop[] }) {
  if (props.length === 0) return <p className="text-muted-foreground">This component has no props.</p>;
  return (
    <div className="border-border my-6 overflow-hidden rounded-md border shadow-sm" data-testid="docs-props">
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr className="bg-muted text-muted-foreground text-left">
            <th className="w-[22%] px-5 py-2.5 font-bold">Name</th>
            <th className="px-5 py-2.5 font-bold">Description</th>
            <th className="w-[18%] px-5 py-2.5 font-bold">Default</th>
          </tr>
        </thead>
        <tbody>
          {props.map((prop) => (
            <tr key={prop.name} className="border-border border-t">
              <td className="px-5 py-2.5 align-top font-bold">
                {prop.name}
                {prop.required && (
                  <span className="text-destructive" title="Required">
                    *
                  </span>
                )}
              </td>
              <td className="px-5 py-2.5 align-top">
                {prop.description && <div className="mb-1">{prop.description}</div>}
                <Code>{prop.type}</Code>
              </td>
              <td className="px-5 py-2.5 align-top">{prop.defaultValue ? <Code>{prop.defaultValue}</Code> : '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BlockView({ block }: { block: DocsBlock }) {
  switch (block.type) {
    case 'heading': {
      const Heading = `h${block.level}` as 'h1';
      return (
        <Heading>
          <Text content={block.content} />
        </Heading>
      );
    }
    case 'paragraph':
      return (
        <p>
          <Text content={block.content} />
        </p>
      );
    case 'list':
      return (
        <ul>
          {block.items.map((item, i) => (
            <li key={i}>
              <Text content={item} />
            </li>
          ))}
        </ul>
      );
    case 'code':
      return (
        <pre>
          <code>{block.text}</code>
        </pre>
      );
    case 'story':
      return <Story story={block.story} id={block.id} />;
    case 'props':
      return <PropsTable props={block.props} />;
  }
}

export default function DocsPage() {
  const { docsId } = useParams();
  const { title, blocks } = useSuspenseQuery(article(docsId)).data;
  // The frames are a pool. The nth frame of this page is the nth frame of the next: it stays, and
  // is shown another story, which a story page that is alive does without loading again. Everything
  // else is new on every page, so React never has a reason to move a frame (which would reload it).
  let frames = 0;
  const key = (block: DocsBlock, i: number) => (block.type === 'story' ? `frame-${frames++}` : `${title}:${i}`);
  return (
    <>
      <title>{`${title.split('/').at(-1)} - Docs ⋅ Turbobook`}</title>
      {/* `relative`, as the addon panel is: what the page positions by itself scrolls with it. */}
      <div className="bg-background relative min-h-0 flex-1 overflow-auto" data-testid="docs">
        <article className="turbobook-prose mx-auto max-w-[1000px] px-5 py-16">
          {blocks.map((block, i) => (
            <BlockView key={key(block, i)} block={block} />
          ))}
        </article>
      </div>
    </>
  );
}
