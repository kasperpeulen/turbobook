// What the editor of a story's code offers while someone types JSX: the components the story's
// file has, after `<`; the props of the component a tag names, inside the tag; and the values a
// prop can have, inside its quotes. All of it is what the server knows of the story's file and of
// its components' types (`ServerApi.tags`), so it is the same in dev and in a static build, and no
// type checker runs in the browser. It is not that: it knows the tags and their props, and nothing
// of the expressions between braces.
import {
  startCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';

import type { Prop } from '../../shared/contracts.ts';

/** The components a story's code can draw, by the name the story's file has them under, each with its props. */
export type Tags = Record<string, Prop[]>;

/** A node of the editor's syntax tree. */
type Node = ReturnType<ReturnType<typeof syntaxTree>['resolveInner']>;

const isTag = (node: Node | null): node is Node =>
  node?.name === 'JSXSelfClosingTag' || node?.name === 'JSXOpenTag';

/** The name a tag is opened with: `Button` of `<Button size="sm">`, `Menu.Item` of `<Menu.Item>`. */
function nameOf(state: EditorState, tag: Node) {
  const name = tag.firstChild?.nextSibling;
  return name && name.name.startsWith('JSX') && name.name !== 'JSXAttribute'
    ? { text: state.sliceDoc(name.from, name.to), to: name.to }
    : undefined;
}

/** The names of the attributes a tag has already. */
function written(state: EditorState, tag: Node) {
  const names = new Set<string>();
  for (let child = tag.firstChild; child; child = child.nextSibling)
    if (child.name === 'JSXAttribute' && child.firstChild)
      names.add(state.sliceDoc(child.firstChild.from, child.firstChild.to));
  return names;
}

/** A value as it is written between quotes: a type says `'small'`, and an option may say it with its quotes too. */
const bare = (value: string) => value.replace(/^(['"])(.*)\1$/, '$2');

/** The values a prop can have, when they are a few strings: its options, or what its type lists (`"sm" | "lg"`). */
function valuesOf(prop: Prop): string[] | undefined {
  if (prop.options) return prop.options.map(bare);
  const members = prop.type
    .split('|')
    .map((member) => member.trim())
    .filter((member) => member !== 'undefined' && member !== 'null');
  return members.length > 0 && members.every((member) => /^(['"]).*\1$/.test(member))
    ? members.map(bare)
    : undefined;
}

/**
 * A prop as something to pick. What is put in is the prop as it is most often written, with the
 * caret where its value goes: `disabled`, `label=""`, `onClick={}`.
 */
function attribute(prop: Prop): Completion {
  const [before, after] =
    prop.kind === 'boolean'
      ? ['', '']
      : prop.kind === 'string' || valuesOf(prop)
        ? ['="', '"']
        : ['={', '}'];
  return {
    label: prop.name,
    type: 'property',
    detail: prop.type,
    info: prop.description || undefined,
    boost: prop.required ? 1 : 0,
    apply(view, _completion, from, to) {
      view.dispatch({
        changes: { from, to, insert: `${prop.name}${before}${after}` },
        selection: { anchor: from + prop.name.length + before.length },
        userEvent: 'input.complete',
      });
      // A prop with a few values it can have: they are offered at once.
      if (valuesOf(prop)) startCompletion(view);
    },
  };
}

/** What can be typed where the caret is, when that is a place in JSX this knows something of. */
export function completions(tags: Tags, context: CompletionContext): CompletionResult | null {
  const { state, pos } = context;
  const node = syntaxTree(state).resolveInner(pos, -1);
  const parent = node.parent;

  // A tag's name: just after `<`, or in the name itself.
  const naming =
    node.name === 'JSXStartTag' ||
    (node.name === 'JSXIdentifier' && isTag(parent) && nameOf(state, parent)?.to === node.to);
  if (naming)
    return {
      from: node.name === 'JSXStartTag' ? pos : node.from,
      options: Object.keys(tags).map((label) => ({ label, type: 'class' })),
      validFor: /^\w*$/,
    };

  // The value of an attribute, between its quotes.
  if (node.name === 'JSXAttributeValue' && parent?.firstChild && isTag(parent.parent)) {
    const tag = nameOf(state, parent.parent);
    const name = state.sliceDoc(parent.firstChild.from, parent.firstChild.to);
    const prop = tags[tag?.text ?? '']?.find((prop) => prop.name === name);
    const options = prop && valuesOf(prop);
    // Inside the quotes, and not after the closing one.
    if (!options || pos <= node.from || (pos === node.to && node.to - node.from > 1)) return null;
    return {
      from: node.from + 1,
      options: options.map((label) => ({ label, type: 'constant' })),
      validFor: /^[^'"]*$/,
    };
  }

  // The name of an attribute: in one that is being typed, or in the room after the tag's name.
  const tag =
    node.name === 'JSXIdentifier' && parent?.name === 'JSXAttribute' && isTag(parent.parent)
      ? parent.parent
      : isTag(node)
        ? node
        : undefined;
  const name = tag && nameOf(state, tag);
  const props = name && tags[name.text];
  if (!tag || !name || !props || pos <= name.to) return null;
  // In the room between attributes, something is offered only when it is asked for.
  if (node === tag && !context.explicit && !/\s$/.test(state.sliceDoc(pos - 1, pos))) return null;
  const has = written(state, tag);
  const typing = node === tag ? undefined : state.sliceDoc(node.from, node.to);
  return {
    from: node === tag ? pos : node.from,
    options: props.filter((prop) => prop.name === typing || !has.has(prop.name)).map(attribute),
    validFor: /^[\w-]*$/,
  };
}
