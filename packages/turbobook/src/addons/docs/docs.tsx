// A docs page in the manager. The server sends the page as data, complete (`api.ts`), and this
// draws it: prose is the HTML Markdown stands for, a story and a piece of the author's own JSX are
// each a story page in a frame, a docs component is drawn from the module of the manager that
// exports it, and the rest is the manager's own components. Nothing of the author's MDX file runs
// here; what runs is what the manager links.
import type { EditorView } from '@codemirror/view';
import {
  Component,
  Suspense,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  api,
  cn,
  CopyIcon,
  MarkupIcon,
  read,
  ShareAltIcon,
  StoryFrame,
  storyPageUrl,
  SyncIcon,
  UndoIcon,
  useArgs,
  useDocsComponents,
  useManager,
  usePageState,
  useParams,
  useSuspenseQuery,
  ZoomIcon,
  ZoomOutIcon,
  ZoomResetIcon,
  type LoaderArgs,
  type Prop,
} from 'turbobook/manager';

import { CODE_BACKGROUND, CODE_COLOURS, lightDark } from '../../shared/code-colours.ts';
import { StoryControls } from '../controls/story.tsx';
import type server from './api.ts';
import type { ArticlePart, DocsStory, StoryCode, TocEntry } from './api.ts';
import { printJsx, textOf } from './snippet.ts';

/** A docs page, as data. */
const article = (docsId: string) =>
  read(api<typeof server>().docs[':docsId'], { param: { docsId } });

export const loader = ({ params, context }: LoaderArgs) =>
  context.queryClient.query(article(params.docsId));

const Code = ({ children }: { children: string }) => (
  <code className="border-border bg-muted text-muted-foreground rounded-sm border px-1 py-0.5 font-mono text-[12px]">
    {children}
  </code>
);

const tool =
  'text-muted-foreground hover:text-foreground hover:bg-muted flex size-7 items-center justify-center rounded-md';

/**
 * A frame of the page: a story, or a piece of the author's own JSX, which is a story too. Every
 * frame of a docs page is this one, so two things are decided in one place. Its height: what the
 * run through Vitest measured, when it has, and the frame's own default until the story says it. And
 * that the story is shown and not played: this is a page to read.
 */
function Frame({
  story,
  scale,
  reruns,
  className,
  code,
}: {
  story: DocsStory;
  scale?: number;
  reruns?: number;
  className?: string;
  /** The story's code as it was edited next to this frame. */
  code?: string;
}) {
  return (
    <StoryFrame
      storyId={story.id}
      title={story.name || 'Story'}
      height={story.height ?? 'unknown'}
      scale={scale}
      reruns={reruns}
      shownOnly
      code={code}
      className={cn('block w-full border-0', className)}
    />
  );
}

/** The story's own page, with the globals of the session, as its frame has them. */
function OpenAlone({ story }: { story: DocsStory }) {
  const { basename } = useManager();
  return (
    <a
      className={tool}
      href={storyPageUrl(basename, usePageState(story.id))}
      target="_blank"
      rel="noreferrer"
      aria-label="Open canvas in new tab"
      title="Open canvas in new tab"
    >
      <ShareAltIcon />
    </a>
  );
}

/**
 * A story's code. Written from its args as they are now when it is its component and its args
 * (`<Button primary />`), so it follows the controls; as it stands in its file otherwise.
 */
function useStoryCode(
  code: StoryCode,
  storyId?: string,
): { text: string; html?: string; tokens?: ReturnType<typeof printJsx> } {
  // The overrides the session holds for this story: what the controls changed.
  const [overrides] = useArgs(storyId ?? '');
  if (!code.jsx || !storyId) return code;
  const tokens = printJsx(code.jsx.component, { ...code.jsx.args, ...overrides });
  return { text: textOf(tokens), tokens };
}

function Source({
  code,
  storyId,
  className,
}: {
  code: StoryCode;
  storyId?: string;
  className?: string;
}) {
  const { html, tokens } = useStoryCode(code, storyId);
  // Shiki's own HTML: a `pre` with a `code` in it, coloured, which the server made of the author's code.
  if (!tokens)
    return (
      <div
        className={cn('turbobook-source', className)}
        data-testid="docs-source"
        dangerouslySetInnerHTML={{ __html: html! }}
      />
    );
  return (
    <div className={cn('turbobook-source', className)} data-testid="docs-source">
      <pre
        className="shiki"
        style={{
          color: lightDark(CODE_COLOURS.plain),
          backgroundColor: lightDark(CODE_BACKGROUND),
        }}
      >
        <code>
          {tokens.map(([kind, text], i) => (
            <span key={i} style={{ color: lightDark(CODE_COLOURS[kind]) }}>
              {text}
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
}

const quiet =
  'text-muted-foreground hover:text-foreground hover:bg-muted flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-bold';

/** Under a canvas: show its code, which opens inside the canvas, and copy it. */
function CodeButtons({
  text,
  open,
  setOpen,
}: {
  text: string;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-1.5 flex gap-1">
      <button
        type="button"
        className={cn(
          quiet,
          open && 'bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary',
        )}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <MarkupIcon />
        {open ? 'Hide code' : 'Show code'}
      </button>
      <button
        type="button"
        className={quiet}
        onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}
        onBlur={() => setCopied(false)}
      >
        <CopyIcon />
        {copied ? 'Copied' : 'Copy code'}
      </button>
    </div>
  );
}

/** The editor, asked for when a story's code is first shown: a page that shows none does not load it. */
const codeMirror = () => import('./code-mirror.ts');

/** How long the code has to be still before the story runs it: half-typed code is an error most of the time. */
const TYPING_MS = 200;

/**
 * A story's code, to edit: the story follows what is typed. First it is the code as the server
 * coloured it, so it is there with the page; the editor takes its place once it has loaded, with
 * the same text, colours and line numbers. `edited` is the code as it was typed, and `undefined`
 * the story as its file has it; `onEdit` hears the next one once the keys are still.
 */
function CodeEditor({
  code,
  name,
  edited,
  onEdit,
}: {
  code: StoryCode;
  name: string;
  edited: string | undefined;
  onEdit: (code: string | undefined) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(undefined);
  const [ready, setReady] = useState(false);
  const typed = useRef<ReturnType<typeof setTimeout>>(undefined);
  const change = useEffectEvent((text: string) => {
    clearTimeout(typed.current);
    typed.current = setTimeout(() => onEdit(text === code.text ? undefined : text), TYPING_MS);
  });
  const mounted = useEffectEvent((mount: Awaited<ReturnType<typeof codeMirror>>['mount']) => {
    view.current = mount(host.current!, {
      doc: edited ?? code.text,
      label: `Code of ${name}`,
      onChange: change,
    });
    setReady(true);
  });

  useEffect(() => {
    let gone = false;
    void codeMirror().then(({ mount }) => !gone && mounted(mount));
    return () => {
      gone = true;
      clearTimeout(typed.current);
      view.current?.destroy();
      view.current = undefined;
    };
  }, []);

  // The code was put back as its file has it (Reset), or the file itself changed: the editor follows.
  useEffect(() => {
    if (edited !== undefined || !view.current) return;
    clearTimeout(typed.current);
    void codeMirror().then(({ replace }) => view.current && replace(view.current, code.text));
  }, [edited, code.text]);

  return (
    <div
      className="turbobook-editor"
      data-testid="docs-source"
      // The colour of a line number, for the code the server coloured: the editor's own are the same.
      style={{ '--turbobook-line-number': lightDark(CODE_COLOURS.comment) } as CSSProperties}
    >
      {!ready && code.html && (
        <div className="turbobook-source" dangerouslySetInnerHTML={{ __html: code.html }} />
      )}
      <div ref={host} />
    </div>
  );
}

/** Storybook's steps: zooming in shows the story at 1.25 times, out at 0.8. */
const ZOOM_STEP = 0.8;

/**
 * A story as Storybook shows it on a docs page: its frame, and, for the primary story or when the
 * page asks, a toolbar above it that reloads the story, zooms it, and opens it alone. With its code
 * shown it is laid out as an example of react.dev is: a tab with the name of the story's file, the
 * code to the left, to edit, and the story to the right, following it; one above the other where
 * the canvas has no room. The code as it was edited is this canvas's own, and its one frame's: no
 * other page of the story has it. `at` is where on which page this canvas is. Its frame is one of
 * a pool and goes on to the next page; its zoom, whether its code is open and what was typed there
 * do not.
 */
function Canvas({
  story,
  code,
  open: opened = false,
  toolbar,
  at,
}: {
  story: DocsStory;
  code?: StoryCode;
  open?: boolean;
  toolbar?: boolean;
  at: string;
}) {
  type State = { at: string; open: boolean; scale: number; reruns: number; code?: string };
  const [state, setState] = useState<State>({ at, open: opened, scale: 1, reruns: 0 });
  // Another page: this canvas starts as that page says, and its frame stays.
  const current = state.at === at ? state : { at, open: opened, scale: 1, reruns: state.reruns };
  if (current !== state) setState(current);
  const set = (patch: Partial<State>) => setState({ ...current, ...patch });
  const editing = Boolean(code && current.open);
  return (
    <section className="my-6" data-testid="docs-story" data-story={story.id}>
      <div className="border-border bg-canvas @container overflow-hidden rounded-md border shadow-sm">
        {toolbar && (
          <div
            className="border-border flex h-10 items-center justify-between border-b px-1.5"
            role="group"
            aria-label="Story tools"
          >
            <div className="flex gap-0.5">
              <button
                type="button"
                className={tool}
                aria-label="Reload story"
                title="Reload story"
                onClick={() => set({ reruns: current.reruns + 1 })}
              >
                <SyncIcon />
              </button>
              <button
                type="button"
                className={tool}
                aria-label="Zoom in"
                title="Zoom in"
                onClick={() => set({ scale: current.scale * ZOOM_STEP })}
              >
                <ZoomIcon />
              </button>
              <button
                type="button"
                className={tool}
                aria-label="Zoom out"
                title="Zoom out"
                onClick={() => set({ scale: current.scale / ZOOM_STEP })}
              >
                <ZoomOutIcon />
              </button>
              <button
                type="button"
                className={tool}
                aria-label="Reset zoom"
                title="Reset zoom"
                onClick={() => set({ scale: 1 })}
              >
                <ZoomResetIcon />
              </button>
            </div>
            <OpenAlone story={story} />
          </div>
        )}
        {editing && (
          <div className="border-border bg-background flex h-10 items-center justify-between border-b pr-1.5 pl-4">
            <span className="border-primary text-primary flex h-full items-center border-b-2 text-[13px] font-bold">
              {code?.file ?? 'Code'}
            </span>
            <button
              type="button"
              className={quiet}
              disabled={current.code === undefined}
              onClick={() => set({ code: undefined })}
            >
              <UndoIcon />
              Reset
            </button>
          </div>
        )}
        {/* The frame keeps its place in this list whether the code is shown or not: it is the same frame. */}
        <div className={cn(editing && 'grid @2xl:grid-cols-2')}>
          <div className={cn(editing && 'border-border @max-2xl:border-t @2xl:border-l')}>
            {/* Next to its code the story has the height of the code, when that is taller. */}
            <Frame
              story={story}
              scale={current.scale}
              reruns={current.reruns}
              className={cn(editing && '@2xl:min-h-full')}
              code={current.code}
            />
          </div>
          {code && current.open && (
            <div className="order-first min-w-0">
              {/* By the story: a frame of the pool that goes on to another story gets that story's editor. */}
              <CodeEditor
                key={story.id}
                code={code}
                name={story.name}
                edited={current.code}
                onEdit={(next) => set({ code: next })}
              />
            </div>
          )}
        </div>
      </div>
      {code && (
        <CodeButtons
          text={current.code ?? code.text}
          open={current.open}
          setOpen={(open) => set({ open })}
        />
      )}
    </section>
  );
}

function PropsTable({ props }: { props: Prop[] }) {
  if (props.length === 0)
    return <p className="text-muted-foreground">This component has no props.</p>;
  return (
    <div
      className="border-border my-6 overflow-hidden rounded-md border shadow-sm"
      data-testid="docs-props"
    >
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
              <td className="px-5 py-2.5 align-top">
                {prop.defaultValue ? <Code>{prop.defaultValue}</Code> : '-'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Problem = ({ children }: { children: ReactNode }) => (
  <p
    className="text-destructive border-destructive/30 bg-destructive/5 rounded-md border px-4 py-3"
    role="alert"
  >
    {children}
  </p>
);

/**
 * Around every docs component: one that throws says so where it stands, and the rest of the page
 * is drawn. On the server React has no error boundary, and leaves the nearest `Suspense` to the
 * browser instead, which draws this.
 */
class Guard extends Component<
  { name: string; line: number; children: ReactNode },
  { error?: Error }
> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <Problem>
        &lt;{this.props.name}&gt; on line {this.props.line} threw: {error.message}
      </Problem>
    );
  }
}

/** A docs component: the export of a module the manager links, or a path into it (`Tabs.Tab`). */
function DocsComponent({
  part,
  at,
}: {
  part: Extract<ArticlePart, { type: 'component' }>;
  at: string;
}) {
  const modules = useDocsComponents();
  const found = part.name
    .split('.')
    .reduce<unknown>(
      (value, key) =>
        value != null && Object.hasOwn(value as object, key)
          ? (value as Record<string, unknown>)[key]
          : undefined,
      modules[part.module],
    );
  if (typeof found !== 'function' && (typeof found !== 'object' || found === null)) {
    return (
      <Problem>
        {modules[part.module]
          ? `<${part.name}> on line ${part.line}: ${part.module} exports no ${part.name}.`
          : `<${part.name}> on line ${part.line}: the manager does not link ${part.module}.`}
      </Problem>
    );
  }
  const Drawn = found as ComponentType<Record<string, unknown>>;
  return (
    <Guard name={part.name} line={part.line}>
      <Suspense>
        <Drawn {...part.props}>
          {part.children.length > 0 ? <Parts parts={part.children} at={at} /> : undefined}
        </Drawn>
      </Suspense>
    </Guard>
  );
}

/** A heading a block makes, with the anchor every heading of the page has. */
function Heading({ level, id, children }: { level: 1 | 2 | 3; id?: string; children: string }) {
  const Tag = `h${level}` as const;
  return (
    <Tag id={id}>
      {id && <a className="turbobook-anchor" aria-hidden="true" tabIndex={-1} href={`#${id}`} />}
      {children}
    </Tag>
  );
}

function Part({ part, at }: { part: ArticlePart; at: string }) {
  switch (part.type) {
    case 'prose':
      // What Markdown stands for, made on the server from the author's own file, and of that only what Markdown can say.
      return (
        <div className="turbobook-prose-part" dangerouslySetInnerHTML={{ __html: part.html }} />
      );
    case 'heading':
      return (
        <Heading level={part.level} id={part.id}>
          {part.text}
        </Heading>
      );
    case 'subtitle':
      return <p className="turbobook-subtitle">{part.text}</p>;
    case 'frame':
      return (
        <div className="my-4" data-testid="docs-frame" data-story={part.story.id}>
          <Frame story={part.story} />
        </div>
      );
    case 'canvas':
      return (
        <Canvas
          story={part.story}
          code={part.code}
          open={part.open}
          toolbar={part.toolbar}
          at={at}
        />
      );
    case 'source':
      return <Source code={part.code} storyId={part.storyId} className="my-6" />;
    case 'controls':
      return (
        <div
          className="border-border @container my-6 overflow-hidden rounded-md border shadow-sm"
          data-testid="docs-controls"
        >
          <StoryControls storyId={part.storyId} data={part.controls} />
        </div>
      );
    case 'props':
      return <PropsTable props={part.props} />;
    case 'component':
      return <DocsComponent part={part} at={at} />;
    case 'problem':
      return <Problem>{part.message}</Problem>;
  }
}

/**
 * A list of parts. On the page itself (`pool`), the frames are a pool: the nth frame of this page
 * is the nth frame of the next, so it stays and is shown another story, which a story page that is
 * alive does without loading again. A part with a frame keeps its place in React's list from page
 * to page, and React never has a reason to move a frame (which would reload it). The places are
 * counted from the data, before anything is drawn. A frame inside a docs component stands in the
 * component's own list, and is new on every page.
 */
function Parts({ parts, at, pool = false }: { parts: ArticlePart[]; at: string; pool?: boolean }) {
  let frames = 0;
  const keys = parts.map((part, i) =>
    pool && (part.type === 'canvas' || part.type === 'frame') ? `frame-${frames++}` : `${at}:${i}`,
  );
  return parts.map((part, i) => <Part key={keys[i]} part={part} at={`${at}:${i}`} />);
}

/**
 * The page's headings, beside it where there is room, as Storybook's table of contents. The one
 * in view is marked as the reader scrolls, which needs the page in the browser; the list itself is
 * in the server's HTML.
 */
function Contents({
  toc,
  scroller,
}: {
  toc: TocEntry[];
  scroller: React.RefObject<HTMLDivElement | null>;
}) {
  const [active, setActive] = useState<string>();
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const mark = () => {
      const top = element.getBoundingClientRect().top + 48;
      let current: string | undefined;
      for (const { id } of toc) {
        const heading = document.getElementById(id);
        if (heading && heading.getBoundingClientRect().top <= top) current = id;
      }
      setActive(current ?? toc[0]?.id);
    };
    mark();
    element.addEventListener('scroll', mark, { passive: true });
    return () => element.removeEventListener('scroll', mark);
  }, [toc, scroller]);
  return (
    <aside className="turbobook-toc" aria-labelledby="turbobook-toc">
      <nav>
        {/* A name of Turbobook's own, which no heading of the page can have: theirs are made of their text, with no prefix. */}
        <h2 id="turbobook-toc" className="sr-only">
          Table of contents
        </h2>
        <ul>
          {toc.map((entry) => (
            <li
              key={entry.id}
              data-level={entry.level}
              data-active={entry.id === active || undefined}
            >
              <a href={`#${entry.id}`}>{entry.text}</a>
            </li>
          ))}
        </ul>
      </nav>
    </aside>
  );
}

export default function DocsPage() {
  const { docsId } = useParams();
  const { title, parts, toc } = useSuspenseQuery(article(docsId)).data;
  const scroller = useRef<HTMLDivElement>(null);
  return (
    <>
      <title>{`${title.split('/').at(-1)} - Docs ⋅ Turbobook`}</title>
      {/* `relative`, as the addon panel is: what the page positions by itself scrolls with it. */}
      <div
        ref={scroller}
        className="bg-background @container relative min-h-0 flex-1 overflow-auto"
        data-testid="docs"
      >
        {/* The article is as wide as the run through Vitest measured its frames at (`REPORT_WIDTH`): the contents stand beside it only where both fit. */}
        <div className="mx-auto flex max-w-[1192px] justify-center gap-8">
          <article className="turbobook-prose min-w-0 max-w-[1000px] flex-1 px-5 py-16">
            <Parts parts={parts} at={docsId} pool />
          </article>
          {toc.length > 1 && <Contents key={docsId} toc={toc} scroller={scroller} />}
        </div>
      </div>
    </>
  );
}
