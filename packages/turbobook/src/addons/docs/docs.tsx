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
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  api,
  cn,
  CopyIcon,
  read,
  ShareAltIcon,
  StoryFrame,
  storyPageUrl,
  SyncIcon,
  UndoIcon,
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

import { StoryControls } from '../controls/story.tsx';
import type server from './api.ts';
import type { ArticlePart, DocsStory, StoryCode, TocEntry } from './api.ts';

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
  code,
}: {
  story: DocsStory;
  scale?: number;
  reruns?: number;
  /** The story's render as it was edited under this frame, compiled. */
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
      className="block w-full border-0"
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

/** Code as the server coloured it: Shiki's own HTML, a `pre` with a `code` in it. */
function Source({ code, className }: { code: StoryCode; className?: string }) {
  return (
    <div
      className={cn('turbobook-source', className)}
      data-testid="docs-source"
      dangerouslySetInnerHTML={{ __html: code.html }}
    />
  );
}

const quiet =
  'text-muted-foreground hover:text-foreground hover:bg-muted flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-bold';

/** Under a canvas: copy its code as it is now, and, when it can be edited, put it back as the story's file has it. */
function CodeButtons({ text, onReset }: { text: string; onReset?: (() => void) | false }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-1.5 flex gap-1">
      <button
        type="button"
        className={quiet}
        onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}
        onBlur={() => setCopied(false)}
      >
        <CopyIcon />
        {copied ? 'Copied' : 'Copy code'}
      </button>
      {onReset !== undefined && (
        <button type="button" className={quiet} disabled={!onReset} onClick={onReset || undefined}>
          <UndoIcon />
          Reset
        </button>
      )}
    </div>
  );
}

/** The editor and the compiler, asked for when a story's code comes near: a page that shows none loads neither, and no page waits for them. */
const codeMirror = () => import('./code-mirror.ts');
const compiler = () => import('./compile.ts');

/** How long the code has to be still before the story runs it: half-typed code is an error most of the time. */
const TYPING_MS = 200;

/** What was typed next to a story, and the same as a story page runs it. */
type Edit = { text: string; compiled: string };

/**
 * How a story is drawn, to edit: the story follows what is typed. First it is the code as the
 * server coloured it, so it is there with the page; the editor takes its place once it has loaded,
 * with the same text and colours. `edited` is what was typed, and `undefined` the
 * story as its file has it; `onEdit` hears the next one once the keys are still and the code
 * compiles. Code that does not is said under it, and the story stays as it was.
 */
function CodeEditor({
  code,
  name,
  edited,
  onEdit,
}: {
  code: StoryCode;
  name: string;
  edited: Edit | undefined;
  onEdit: (edit: Edit | undefined) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(undefined);
  const [mount, setMount] = useState<Awaited<ReturnType<typeof codeMirror>>['mount']>();
  const [mistake, setMistake] = useState<string>();
  const typed = useRef<ReturnType<typeof setTimeout>>(undefined);
  const settle = useEffectEvent(async (text: string) => {
    if (text === code.text) return (setMistake(undefined), onEdit(undefined));
    const [{ compile }, { mistakeLine }] = await Promise.all([compiler(), codeMirror()]);
    // Newer keys have come meanwhile: theirs is the word.
    if (!view.current || view.current.state.doc.toString() !== text) return;
    const compiled = compile(text, code.edit === 'jsx');
    if (compiled !== undefined) return (setMistake(undefined), onEdit({ text, compiled }));
    // Which line, when there is more than one.
    const line = text.includes('\n') && mistakeLine(view.current);
    setMistake(`This does not compile${line ? `: see line ${line}` : ''}.`);
  });
  const change = useEffectEvent((text: string) => {
    clearTimeout(typed.current);
    typed.current = setTimeout(() => void settle(text), TYPING_MS);
  });
  const start = useEffectEvent(() => edited?.text ?? code.text);

  // The editor is asked for as a story's frame is loaded: when it comes near.
  useEffect(() => {
    let gone = false;
    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        near.disconnect();
        void codeMirror().then(({ mount }) => !gone && setMount(() => mount));
      },
      { rootMargin: '600px' },
    );
    near.observe(host.current!);
    return () => {
      gone = true;
      near.disconnect();
    };
  }, []);
  // It takes the place of the code that stood there in one paint: nothing is seen of the two together.
  useLayoutEffect(() => {
    if (!mount) return;
    view.current = mount(host.current!, {
      doc: start(),
      label: `Code of ${name}`,
      onChange: change,
    });
    return () => {
      clearTimeout(typed.current);
      view.current?.destroy();
      view.current = undefined;
    };
  }, [mount, name]);

  // The code was put back as its file has it (Reset), or the file itself changed: the editor follows.
  useEffect(() => {
    if (edited !== undefined || !view.current) return;
    clearTimeout(typed.current);
    setMistake(undefined);
    void codeMirror().then(({ replace }) => view.current && replace(view.current, code.text));
  }, [edited, code.text]);

  return (
    <div className="turbobook-editor">
      {!mount && <Source code={code} />}
      <div ref={host} data-testid={mount ? 'docs-source' : undefined} />
      {mistake && (
        <p
          role="alert"
          className="border-border text-destructive m-0 border-t px-4 py-2 font-mono text-[12px]"
        >
          {mistake}
        </p>
      )}
    </div>
  );
}

/** Storybook's steps: zooming in shows the story at 1.25 times, out at 0.8. */
const ZOOM_STEP = 0.8;

/**
 * A story as Storybook shows it on a docs page: its frame, and, for the primary story or when the
 * page asks, a toolbar above it that reloads the story, zooms it, and opens it alone. Under the
 * story stands how it is drawn, its JSX or its render function and nothing else of it, always, and
 * it is an editor: the story follows what is typed. What was typed is this canvas's own, and its
 * one frame's: no other page of the story has it. `at` is where on which page this canvas is. Its
 * frame is one of a pool and goes on to the next page; its zoom and what was typed there do not.
 */
function Canvas({
  story,
  code,
  toolbar,
  at,
}: {
  story: DocsStory;
  code?: StoryCode;
  toolbar?: boolean;
  at: string;
}) {
  type State = { at: string; scale: number; reruns: number; edit?: Edit };
  const [state, setState] = useState<State>({ at, scale: 1, reruns: 0 });
  // Another page: this canvas starts anew, and its frame stays.
  const current = state.at === at ? state : { at, scale: 1, reruns: state.reruns };
  if (current !== state) setState(current);
  const set = (patch: Partial<State>) => setState({ ...current, ...patch });
  return (
    <section className="my-6" data-testid="docs-story" data-story={story.id}>
      <div className="border-border bg-canvas overflow-hidden rounded-md border shadow-sm">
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
        <Frame
          story={story}
          scale={current.scale}
          reruns={current.reruns}
          code={current.edit?.compiled}
        />
        {code && (
          <div className="border-border border-t">
            {/* By the story: a frame of the pool that goes on to another story gets that story's editor. */}
            {code.edit ? (
              <CodeEditor
                key={story.id}
                code={code}
                name={story.name}
                edited={current.edit}
                onEdit={(edit) => set({ edit })}
              />
            ) : (
              <div className="turbobook-editor">
                <Source code={code} />
              </div>
            )}
          </div>
        )}
      </div>
      {code && (
        <CodeButtons
          text={current.edit?.text ?? code.text}
          onReset={code.edit && (current.edit ? () => set({ edit: undefined }) : false)}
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
      return <Canvas story={part.story} code={part.code} toolbar={part.toolbar} at={at} />;
    case 'source':
      return <Source code={part.code} className="my-6" />;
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
