// A docs page in the manager. The server sends the page as data, complete (`api.ts`), and this
// draws it: prose is the HTML Markdown stands for, a story and a piece of the author's own JSX are
// each a story page in a frame, and the rest is the manager's own components. Nothing of the
// author's file runs here.
import { useState } from 'react';
import { StoryControls } from 'turbobook-addon-controls/story';
import { api, cn, CopyIcon, MarkupIcon, read, ShareAltIcon, StoryFrame, storyPageUrl, useManager, usePageState, useParams, useSuspenseQuery, type LoaderArgs, type Prop } from 'turbobook/manager';

import type server from './api.ts';
import type { ArticlePart, DocsStory } from './api.ts';

/** A docs page, as data. */
const article = (docsId: string) => read(api<typeof server>().docs[':docsId'], { param: { docsId } });

export const loader = ({ params, context }: LoaderArgs) => context.queryClient.fetchQuery(article(params.docsId));

const Code = ({ children }: { children: string }) => <code className="border-border bg-muted text-muted-foreground rounded-sm border px-1 py-0.5 font-mono text-[12px]">{children}</code>;

/**
 * A frame of the page: a story, or a piece of the author's own JSX, which is a story too. Every
 * frame of a docs page is this one, so two things are decided in one place. Its height: what the
 * server's browser measured, when it has, and the frame's own default until the story says it. And
 * that the story is shown and not played: this is a page to read.
 */
function Frame({ story }: { story: DocsStory }) {
  return <StoryFrame storyId={story.id} title={story.name || 'Story'} height={story.height ?? 'unknown'} shownOnly className="block w-full border-0" />;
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

const Source = ({ code, className }: { code: string; className?: string }) => (
  <pre className={cn('m-0 overflow-auto bg-[#1b1c1d] p-4 font-mono text-[13px] leading-5 text-[#c9cccf]', className)} data-testid="docs-source">
    <code>{code}</code>
  </pre>
);

const quiet = 'text-muted-foreground hover:text-foreground hover:bg-muted flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-bold';

/** The story as it is written, under its canvas: closed until it is asked for, unless the page says otherwise. */
function StoryCode({ code, open: opened = false }: { code: string; open?: boolean }) {
  const [open, setOpen] = useState(opened);
  const [copied, setCopied] = useState(false);
  return (
    <>
      <div className="mt-1.5 flex gap-1">
        <button type="button" className={quiet} aria-expanded={open} onClick={() => setOpen(!open)}>
          <MarkupIcon />
          {open ? 'Hide code' : 'Show code'}
        </button>
        <button type="button" className={quiet} onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(true))} onBlur={() => setCopied(false)}>
          <CopyIcon />
          {copied ? 'Copied' : 'Copy code'}
        </button>
      </div>
      {open && <Source code={code} className="mt-1.5 rounded-md" />}
    </>
  );
}

/**
 * A story as Storybook shows it on a docs page: its frame, a link to its own page, and under it
 * its code. `at` is where on which page this canvas is. Its frame is one of a pool and goes on to
 * the next page; whether its code is open does not.
 */
function Canvas({ story, code, open, at }: { story: DocsStory; code?: string; open?: boolean; at: string }) {
  return (
    <section className="my-6" data-testid="docs-story" data-story={story.id}>
      <div className="border-border bg-canvas overflow-hidden rounded-md border shadow-sm">
        <div className="border-border flex h-10 items-center justify-end border-b px-2.5">
          <OpenAlone story={story} />
        </div>
        <Frame story={story} />
      </div>
      {code !== undefined && <StoryCode key={at} code={code} open={open} />}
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

function Part({ part, at }: { part: ArticlePart; at: string }) {
  switch (part.type) {
    case 'prose':
      // What Markdown stands for, made on the server from the author's own file, and of that only what Markdown can say.
      return <div dangerouslySetInnerHTML={{ __html: part.html }} />;
    case 'heading': {
      const Heading = `h${part.level}` as const;
      return <Heading id={part.id}>{part.text}</Heading>;
    }
    case 'frame':
      return (
        <div className="my-4" data-testid="docs-frame" data-story={part.story.id}>
          <Frame story={part.story} />
        </div>
      );
    case 'canvas':
      return <Canvas story={part.story} code={part.code} open={part.open} at={at} />;
    case 'source':
      return <Source code={part.code} className="my-6 rounded-md" />;
    case 'controls':
      return (
        <div className="border-border @container my-6 overflow-hidden rounded-md border shadow-sm" data-testid="docs-controls">
          <StoryControls storyId={part.storyId} data={part.controls} />
        </div>
      );
    case 'props':
      return <PropsTable props={part.props} />;
    case 'problem':
      return (
        <p className="text-destructive border-destructive/30 bg-destructive/5 rounded-md border px-4 py-3" role="alert">
          {part.message}
        </p>
      );
  }
}

export default function DocsPage() {
  const { docsId } = useParams();
  const { title, parts } = useSuspenseQuery(article(docsId)).data;
  // The frames are a pool. The nth frame of this page is the nth frame of the next: it stays, and
  // is shown another story, which a story page that is alive does without loading again. So a part
  // with a frame keeps its place in React's list from page to page, and React never has a reason to
  // move a frame (which would reload it). Everything else is new on every page.
  let frames = 0;
  const key = (part: ArticlePart, i: number) => (part.type === 'canvas' || part.type === 'frame' ? `frame-${frames++}` : `${docsId}:${i}`);
  return (
    <>
      <title>{`${title.split('/').at(-1)} - Docs ⋅ Turbobook`}</title>
      {/* `relative`, as the addon panel is: what the page positions by itself scrolls with it. */}
      <div className="bg-background relative min-h-0 flex-1 overflow-auto" data-testid="docs">
        <article className="turbobook-prose mx-auto max-w-[1000px] px-5 py-16">
          {parts.map((part, i) => (
            <Part key={key(part, i)} part={part} at={`${docsId}:${i}`} />
          ))}
        </article>
      </div>
    </>
  );
}
