// A story's code, where the story is shown: under it on a docs page, and in the first panel of
// its own page. It is how the story is drawn, as one expression, and it is an editor: the story
// follows what is typed. What was typed is the session's (`useEdit`), so every place that shows
// the story's code in this tab says the same, and every frame of the story draws it.
import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { CheckIcon, CopyIcon, UndoIcon } from '@storybook/icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';

import { CODE_BACKGROUND, lightDark } from '../../shared/code-colours.ts';
import type { CodeElement } from '../../shared/code-element.ts';
import type { StoryCode } from '../../shared/server-api.ts';
import { cn } from '../lib/utils.ts';
import { api, read } from '../read.ts';
import { useEdit } from '../session.ts';

/**
 * Narrower than this, code has no room as it is written (80 columns), and its narrow form is
 * shown. The classes of `Source` say the same width, for the page as the server drew it.
 */
const NARROW_PX = 660;

/**
 * Code as the server coloured it: Shiki's own HTML, a `pre` with a `code` in it. Code that has a
 * narrow form is there in both, and the width of the place says which is shown, so a page is
 * right on its first paint whatever it is read on.
 */
export function Source({ code, className }: { code: StoryCode; className?: string }) {
  return (
    <div className={cn('@container', className)}>
      <div
        className={cn('turbobook-source', code.narrow && '@max-[660px]:hidden')}
        data-testid="source"
        dangerouslySetInnerHTML={{ __html: code.html }}
      />
      {code.narrow && (
        <div
          className="turbobook-source @min-[660px]:hidden"
          dangerouslySetInnerHTML={{ __html: code.narrow.html }}
        />
      )}
    </div>
  );
}

/** Whether a place is narrow, and stays told as it is resized. Wide on the server, as a page is until it says otherwise. */
function useNarrow(place: RefObject<HTMLElement | null>) {
  return useSyncExternalStore(
    (tell) => {
      const resized = new ResizeObserver(tell);
      if (place.current) resized.observe(place.current);
      return () => resized.disconnect();
    },
    () => (place.current?.clientWidth ?? NARROW_PX) < NARROW_PX,
    () => false,
  );
}

type Editor = typeof import('./code-mirror.ts');
/**
 * The editor, once it has loaded, and who waits for it. It is asked for when a story's code comes
 * near, so a page that shows none never loads it and no page waits for it. Once it is there, the
 * code of the next story is an editor from its first paint.
 */
let loaded: Editor | undefined;
const waiting = new Set<() => void>();
const whenLoaded = (tell: () => void) => (waiting.add(tell), () => void waiting.delete(tell));
const codeMirror = async () => {
  loaded ??= await import('./code-mirror.ts');
  for (const tell of waiting) tell();
  return loaded;
};
/** The compiler, asked for when something was typed. */
const compiler = () => import('./compile.ts');

/** An element of a story's code, and the code it is an element of. */
type InCode = CodeElement & { text: string };
/**
 * The element of a story's code that its controls are of. `first` are the props its tag wrote
 * when the caret came to it or its code was last typed: they are shown first, and a control that
 * writes another one does not move it under the hand that sets it.
 */
type Selected = InCode & { first: string[] };
/**
 * `set` writes one of its props in the story's code. `undefined` takes the prop out.
 * `setHeld` changes what it holds: `take` of its elements out from the one at `index` on, and
 * the code `put` in their place. `go` makes the controls those of another element: the one at `at`.
 */
export type SelectedElement = Selected & {
  set: (name: string, value: unknown) => Promise<void>;
  setHeld: (change: { index: number; take?: number; put?: string }) => Promise<void>;
  go: (at: number) => Promise<void>;
};

/** The editors that are on the page, by their story: the caret of one says which element the controls are of. */
const editors = new Map<string, (at: number) => void>();

// What the editor of a story that was last used says its controls are of: the element its caret is in.
const selected = new Map<string, Selected>();
const selecting = new Set<() => void>();
const whenSelected = (tell: () => void) => (selecting.add(tell), () => void selecting.delete(tell));
const says = (element?: InCode) =>
  element && JSON.stringify([element.name, element.at, element.props, element.text]);
function select(storyId: string, element?: InCode, first = Object.keys(element?.props ?? {})) {
  // The caret moved within the element: it is the same to who shows it.
  if (says(selected.get(storyId)) === says(element)) return;
  if (element) selected.set(storyId, { ...element, first });
  else selected.delete(storyId);
  for (const tell of selecting) tell();
}

/**
 * The element a story's controls are of, when its code takes no args: the one the caret is in. Before a
 * caret is anywhere it is the first element that is the story's component. The server says that
 * one with the code (`StoryCode.element`), so the controls are right with the page, before any
 * editor has loaded; of code that was edited in this tab, it is read here.
 */
export function useElement(storyId: string, code?: StoryCode): SelectedElement | undefined {
  const said = useSyncExternalStore(
    whenSelected,
    () => selected.get(storyId),
    () => undefined,
  );
  const [edit, setEdit] = useEdit(storyId);
  const start = code?.element;
  if (!start) return undefined;
  const whole = (element: CodeElement | undefined, text: string) =>
    element && { ...element, text, first: Object.keys(element.props) };
  // An edit was typed in this tab, with the editor: it is loaded.
  const element =
    said ??
    (edit
      ? whole(loaded?.firstElement(edit.text, start.name), edit.text)
      : whole(start, code.text));
  if (!element) return undefined;
  /** Writes the code another way, as `next` says of the element as it is now. */
  const write = async (next: (editor: Editor, now: Selected) => string | undefined) => {
    const [editor, { compile }] = await Promise.all([codeMirror(), compiler()]);
    // Of the code as it is now: a control can be set again before this is drawn again.
    const now = selected.get(storyId) ?? element;
    const text = next(editor, now);
    if (text === undefined) return;
    const args = code.edit === 'function';
    // Code that says what the story's file says is no edit.
    setEdit(
      text === code.text || text === code.narrow?.text
        ? undefined
        : { text, compiled: compile(text, !args) ?? edit?.compiled, args },
    );
    const written = editor.elementOf(text, now.at);
    select(storyId, written && { ...written, text }, now.first);
  };
  return {
    ...element,
    set: (name, value) => write(({ withProp }, now) => withProp(now.text, now.at, name, value)),
    setHeld: (change) => write(({ withHeld }, now) => withHeld(now.text, now.at, change)),
    async go(at) {
      // An editor of the story that is on the page puts its caret there, and says so itself.
      const editor = editors.get(storyId);
      if (editor) return editor(at);
      const { elementOf } = await codeMirror();
      const { text } = selected.get(storyId) ?? element;
      const there = elementOf(text, at);
      select(storyId, there && { ...there, text });
    },
  };
}

/** How long the code has to be still before the story runs it: half-typed code is an error most of the time. */
const TYPING_MS = 200;

/** Copies text, and says for a moment that it did. */
function useCopy(text: string) {
  const [copied, setCopied] = useState(false);
  return {
    copied,
    // A page that is not served securely (a phone, by an address of the network) has no clipboard.
    copy: () =>
      void navigator.clipboard?.writeText(text).then(
        () => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        },
        () => {},
      ),
  };
}

const tool =
  'text-muted-foreground hover:text-foreground hover:bg-muted flex size-7 items-center justify-center rounded-md';

/**
 * The code of one story. First it is the code as the server coloured it, so it is there with the
 * page; the editor takes its place once it has loaded, with the same text and colours. The story
 * follows once the keys are still and the code compiles. Code that does not is said under it, and
 * the story stays as it was. Code that is not how the story is drawn (`code.edit`) is only shown.
 *
 * Over the code, in its corner, stands a button that copies it. `reset`: and, once the code was
 * edited, one that puts it back as the story's file has it. Leave that out where something next
 * to the code puts it back (the Controls panel, whose Reset is the story's).
 *
 * Give it the story's id as its key where one place shows one story after another.
 */
export function StoryEditor({
  storyId,
  name,
  code,
  reset,
  className,
}: {
  storyId: string;
  /** What the editor is called: the story's name. */
  name: string;
  code: StoryCode;
  reset?: boolean;
  className?: string;
}) {
  const [edit, setEdit] = useEdit(storyId);
  const place = useRef<HTMLDivElement>(null);
  // The code as it is written for a place this wide.
  const narrow = useNarrow(place);
  const written = (narrow && code.narrow) || code;
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(undefined);
  // A page that came from the server starts as the server drew it: with the code, and no editor.
  const editor = useSyncExternalStore(
    whenLoaded,
    () => (code.edit ? loaded : undefined),
    () => undefined,
  );
  const [mistake, setMistake] = useState<string>();
  const typed = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The story's code as the tab has it: what was typed, or what its file says. */
  const text = edit?.text ?? written.text;
  /** What this editor holds because of the tab: what it started with, followed, or said itself. Anything else the tab says is news to it. */
  const held = useRef(text);
  // What is copied is the code as it is written where there is room for it.
  const { copied, copy } = useCopy(edit?.text ?? code.text);

  const settle = useEffectEvent(async (typedText: string) => {
    held.current = typedText;
    if (typedText === written.text) return (setMistake(undefined), setEdit(undefined));
    const { compile } = await compiler();
    // Newer keys have come meanwhile: theirs is the word.
    if (!view.current || view.current.state.doc.toString() !== typedText) return;
    const args = code.edit === 'function';
    const compiled = compile(typedText, !args);
    if (compiled !== undefined)
      return (setMistake(undefined), setEdit({ text: typedText, compiled, args }));
    // The tab knows what was typed, and the story stays as the code last compiled.
    setEdit({ text: typedText, compiled: edit?.compiled, args });
    // Which line, when there is more than one.
    const line = typedText.includes('\n') && editor!.mistakeLine(view.current);
    setMistake(`This does not compile${line ? `: see line ${line}` : ''}.`);
  });
  const change = useEffectEvent((typedText: string) => {
    clearTimeout(typed.current);
    typed.current = setTimeout(() => void settle(typedText), TYPING_MS);
  });
  /** Someone put the caret in this editor: from then on the controls are of the element it is in. */
  const touched = useRef(false);
  const caret = useEffectEvent((state: EditorState, focused = false) => {
    if (focused) touched.current = true;
    const text = state.doc.toString();
    const element = touched.current
      ? editor!.elementAt(state)
      : editor!.firstElement(text, code.element?.name);
    select(storyId, element && { ...element, text });
  });
  /** The editor holds this text, whatever was typed in it. */
  const put = (next: string) => {
    clearTimeout(typed.current);
    setMistake(undefined);
    held.current = next;
    if (view.current) editor!.replace(view.current, next);
  };
  const start = useEffectEvent(() => text);
  /** The code's elements have the controls. */
  const controlled = code.element !== undefined;
  // What the code can name, for what the editor offers while typing. The server says it once per
  // story, when it is first asked for; an editor that hears nothing offers nothing.
  const queryClient = useQueryClient();
  const tags = useEffectEvent(() =>
    queryClient
      .query({
        ...read(api().tags[':storyId'], { param: { storyId } }),
        staleTime: Infinity,
      })
      .catch(() => ({})),
  );

  // The editor is asked for as a story's frame is loaded: when its code comes near, in the page or
  // in what scrolls it (a docs page, the panel).
  useEffect(() => {
    if (!code.edit || loaded) return;
    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        near.disconnect();
        void codeMirror();
      },
      { rootMargin: '600px', scrollMargin: '600px' },
    );
    near.observe(host.current!.parentElement!);
    return () => near.disconnect();
  }, [code.edit]);
  // It takes the place of the code that stood there in one paint: nothing is seen of the two together.
  useLayoutEffect(() => {
    if (!editor) return;
    view.current = editor.mount(host.current!, {
      doc: start(),
      label: `Code of ${name}`,
      onChange: change,
      // Code that takes no args has its props written in it. A function that takes the story's args has controls of those.
      onCaret: controlled ? caret : undefined,
      tags,
    });
    const here = view.current;
    const go = (at: number) => {
      touched.current = true;
      // Inside the tag, past its `<`: there the element at the caret is this one.
      here.dispatch({ selection: { anchor: at + 1 } });
    };
    // An element that was gone to before this editor was there, in this same text, stays the one.
    const before = selected.get(storyId);
    if (controlled && before?.text === here.state.doc.toString()) go(before.at);
    else if (controlled) caret(here.state);
    if (controlled) editors.set(storyId, go);
    return () => {
      if (editors.get(storyId) === go) editors.delete(storyId);
      select(storyId, undefined);
      clearTimeout(typed.current);
      view.current?.destroy();
      view.current = undefined;
    };
  }, [editor, name, storyId, controlled]);
  // The code changed somewhere else: in another editor of the story, by a Reset, or in its file. This one follows.
  const follow = useEffectEvent(() => text !== held.current && put(text));
  useEffect(() => {
    follow();
  }, [text]);

  return (
    <div ref={place} className={cn('relative', className)} data-testid="story-code">
      <div className="turbobook-editor" data-reset={reset || undefined}>
        {!editor && <Source code={code} />}
        <div ref={host} data-testid={editor ? 'source' : undefined} />
      </div>
      <div
        className="absolute top-3 right-3 flex gap-0.5 rounded-md"
        style={{ background: lightDark(CODE_BACKGROUND) }}
        role="group"
        aria-label="Code tools"
      >
        {reset && edit && (
          <button
            type="button"
            className={tool}
            aria-label="Reset code"
            title="Reset code"
            onClick={() => setEdit(undefined)}
          >
            <UndoIcon />
          </button>
        )}
        <button
          type="button"
          className={tool}
          aria-label={copied ? 'Copied' : 'Copy code'}
          title="Copy code"
          onClick={copy}
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
        </button>
      </div>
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
