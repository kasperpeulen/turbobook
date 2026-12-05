// The editor a story's code is edited in: CodeMirror, as react.dev's examples have it. It is asked
// for when a story's code is first shown, so a page that shows none does not load it. Its colours
// are the ones the server gives code (`shared/code-colours.ts`), by the kinds CodeMirror's own
// parser tells apart, so the code looks the same before and after the editor is there.
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import {
  bracketMatching,
  HighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { drawSelection, EditorView, keymap, lineNumbers } from '@codemirror/view';
import { tags } from '@lezer/highlight';

import { CODE_BACKGROUND, CODE_COLOURS, lightDark } from '../../shared/code-colours.ts';

const colour = (kind: keyof typeof CODE_COLOURS) => lightDark(CODE_COLOURS[kind]);

// Which kind a token is, as react.dev's examples sort them.
const colours = HighlightStyle.define([
  { tag: tags.keyword, color: colour('keyword') },
  { tag: [tags.atom, tags.number, tags.bool], color: colour('static') },
  { tag: tags.standard(tags.tagName), color: colour('tag') },
  {
    tag: [
      tags.function(tags.variableName),
      tags.definition(tags.function(tags.variableName)),
      tags.tagName,
    ],
    color: colour('definition'),
  },
  { tag: tags.propertyName, color: colour('property') },
  { tag: [tags.literal, tags.inserted], color: colour('string') },
  { tag: [tags.comment, tags.quote], color: colour('comment') },
]);

const look = EditorView.theme({
  '&': { color: colour('plain'), backgroundColor: lightDark(CODE_BACKGROUND) },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'inherit', lineHeight: 'inherit' },
  '.cm-content': { padding: '16px 0', caretColor: colour('plain') },
  '.cm-line': { padding: '0 16px 0 0' },
  // The numbers stay where they are while a long line is scrolled: the code goes under them.
  '.cm-gutters': {
    color: colour('comment'),
    backgroundColor: lightDark(CODE_BACKGROUND),
    border: 'none',
  },
  '.cm-lineNumbers .cm-gutterElement': { minWidth: '44px', padding: '0 16px 0 0' },
  '.cm-cursor': { borderLeftColor: colour('plain') },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':
    { backgroundColor: 'light-dark(#c8e1ff, #2f4f6f)' },
  '.cm-matchingBracket': { backgroundColor: 'light-dark(#e4e7eb, #343a46)', outline: 'none' },
});

/** An editor in `parent`, with `doc` in it. `onChange` hears the text after every change of it. */
export function mount(
  parent: HTMLElement,
  { doc, label, onChange }: { doc: string; label: string; onChange: (text: string) => void },
) {
  return new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        lineNumbers(),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        // Tab stays the browser's, so the keyboard can leave the editor.
        keymap.of([...defaultKeymap, ...historyKeymap]),
        javascript({ jsx: true, typescript: true }),
        syntaxHighlighting(colours),
        look,
        EditorView.contentAttributes.of({ 'aria-label': label }),
        EditorView.updateListener.of(
          (update) => update.docChanged && onChange(update.state.doc.toString()),
        ),
      ],
    }),
  });
}

/** Puts `doc` in the editor, in place of what is there, and shows it from its start: a long line that was typed may have scrolled it away. */
export function replace(view: EditorView, doc: string) {
  if (view.state.doc.toString() !== doc)
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: doc },
      selection: { anchor: 0 },
      scrollIntoView: true,
    });
}
