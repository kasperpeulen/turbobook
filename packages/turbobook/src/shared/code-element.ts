// A JSX element of a story's code, as the editor's own parser reads it: what its tag gives it, as
// values, and the code with one of those written another way. It is what makes a control an
// editor of the code: a control shows what a tag says and writes what it is set to, for every
// element of the code and not only the story's component. The server reads with it too (the
// element a story's controls start with), so a page is right before any editor has loaded.
import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { EditorState, type ChangeSpec } from '@codemirror/state';

import { isOpaque, type Opaque } from './contracts.ts';

/** A node of the parser's syntax tree. */
export type Node = ReturnType<ReturnType<typeof syntaxTree>['resolveInner']>;

export const isTag = (node: Node | null): node is Node =>
  node?.name === 'JSXSelfClosingTag' || node?.name === 'JSXOpenTag';

/** The name a tag is opened with: `Button` of `<Button size="sm">`, `Menu.Item` of `<Menu.Item>`. */
export function nameOf(state: EditorState, tag: Node) {
  const name = tag.firstChild?.nextSibling;
  return name && name.name.startsWith('JSX') && name.name !== 'JSXAttribute'
    ? { text: state.sliceDoc(name.from, name.to), to: name.to }
    : undefined;
}

/** Code as the editor holds it: its text, and the tree its parser makes of it. */
const read = (text: string) =>
  EditorState.create({ doc: text, extensions: [javascript({ jsx: true, typescript: true })] });

export type CodeElement = {
  /** The name its tag is opened with: `ToggleGroupItem`, `Menu.Item`, `div`. */
  name: string;
  /** Where its tag starts in the code. A change of what the tag gives leaves it where it is. */
  at: number;
  /**
   * What it is given, by name. A value the code writes out is that value: `size="sm"` is `'sm'`,
   * `disabled` is `true`, `count={3}` is `3`, and text between its tags is `children`. What the
   * code says another way (a call, a function, JSX) is the code, as an `Opaque`.
   */
  props: Record<string, unknown>;
  /** The elements it is in, outermost first. */
  within: { name: string; at: number }[];
  /**
   * The elements between its tags, in order. Nothing when code stands there too (`{items.map(…)}`):
   * then what it holds is not written out.
   */
  holds?: { name: string; at: number }[];
};

const tree = (state: EditorState) =>
  ensureSyntaxTree(state, state.doc.length, 100) ?? syntaxTree(state);
const children = (node: Node) => {
  const nodes: Node[] = [];
  for (let child = node.firstChild; child; child = child.nextSibling) nodes.push(child);
  return nodes;
};
/** A node that is not punctuation: those are named by their one character. */
const isCode = (node: Node) => node.name.length > 1;

/** The tag of the innermost element a place is in, or touches: before it, or after it. */
function tagAt(state: EditorState, at: number): Node | undefined {
  const tags = ([-1, 1] as const).flatMap((side) => {
    for (let node: Node | null = tree(state).resolveInner(at, side); node; node = node.parent) {
      // An element is its tags and what is between them. A fragment has no name, and is passed by.
      const tag = node.name === 'JSXElement' ? node.firstChild : node;
      if (isTag(tag) && nameOf(state, tag)) return [tag];
    }
    return [];
  });
  // Of the element on either side, the one inside the other.
  return tags.toSorted((a, b) => b.from - a.from)[0];
}

/** A value the code writes out, or nothing when it says it another way. */
function literal(state: EditorState, node: Node): { value: unknown } | undefined {
  const text = state.sliceDoc(node.from, node.to);
  switch (node.name) {
    case 'String':
      // Without a backslash, what is between the quotes is the string.
      return text.includes('\\') ? undefined : { value: text.slice(1, -1) };
    case 'Number':
    case 'UnaryExpression': {
      const number = Number(text.replaceAll(/[\s_]/g, ''));
      return /^-?\s*[\d.]/.test(text) && !Number.isNaN(number) ? { value: number } : undefined;
    }
    case 'BooleanLiteral':
      return { value: text === 'true' };
    case 'null':
      return { value: null };
    case 'ArrayExpression': {
      const items = children(node)
        .filter(isCode)
        .map((item) => literal(state, item));
      return items.every((item) => item !== undefined)
        ? { value: items.map((item) => item.value) }
        : undefined;
    }
    case 'ObjectExpression': {
      const entries = children(node)
        .filter(isCode)
        .map((property): [string, unknown] | undefined => {
          const [key, colon, value, ...more] = children(property);
          if (property.name !== 'Property' || colon?.name !== ':' || !value || more.length > 0)
            return undefined;
          const name =
            key.name === 'PropertyDefinition'
              ? { value: state.sliceDoc(key.from, key.to) }
              : literal(state, key);
          const item = literal(state, value);
          return name && item ? [String(name.value as string), item.value] : undefined;
        });
      return entries.every((entry) => entry !== undefined)
        ? { value: Object.fromEntries(entries) }
        : undefined;
    }
    default:
      return undefined;
  }
}

/** What an attribute gives: its value where the code writes one out, and else its code. */
function given(state: EditorState, value: Node | undefined): unknown {
  // A name alone says yes.
  if (!value) return true;
  const text = state.sliceDoc(value.from, value.to);
  if (value.name === 'JSXAttributeValue') return text.slice(1, -1);
  // Between braces: `{`, an expression, `}`.
  const expression = value.firstChild?.nextSibling;
  const read = expression && isCode(expression) ? literal(state, expression) : undefined;
  if (read) return read.value;
  const code = text.slice(1, -1).trim();
  return (
    expression?.name === 'ArrowFunction' || expression?.name === 'FunctionExpression'
      ? { $fn: code }
      : expression?.name === 'JSXElement'
        ? { $jsx: code }
        : { $instance: code }
  ) satisfies Opaque;
}

/** What stands between an element's tags: where it is, and what it is when it is text. */
function contentOf(state: EditorState, tag: Node) {
  const between: Node[] = [];
  let node = tag.nextSibling;
  for (; node && node.name !== 'JSXCloseTag'; node = node.nextSibling) between.push(node);
  // A tag that closes itself has nothing after it, and code that is being typed may have no closing tag yet.
  if (!node) return undefined;
  const code = state.sliceDoc(tag.to, node.from);
  // Text is one string, as JSX reads it: its lines without the room around them.
  const text = code
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ');
  const value = between.every((part) => part.name === 'JSXText')
    ? text || undefined
    : ({ $jsx: code.trim() } satisfies Opaque);
  return { from: tag.to, to: node.from, code, value };
}

const attributesOf = (tag: Node) => children(tag).filter((node) => node.name === 'JSXAttribute');
const nameOfAttribute = (state: EditorState, attribute: Node) =>
  state.sliceDoc(attribute.firstChild!.from, attribute.firstChild!.to);

/** The element a place of the code is in, which is where the caret is when nothing else is said: the innermost one that has a name. */
export function elementAt(
  state: EditorState,
  at = state.selection.main.head,
): CodeElement | undefined {
  const tag = tagAt(state, at);
  if (!tag) return undefined;
  const props: Record<string, unknown> = {};
  for (const attribute of attributesOf(tag))
    props[nameOfAttribute(state, attribute)] = given(state, children(attribute)[2]);
  const content = contentOf(state, tag);
  if (content?.value !== undefined) props.children = content.value;
  const within: CodeElement['within'] = [];
  // An element is its tags and what is between them: what it is in starts above that.
  for (let outer = tag.parent?.parent; outer; outer = outer.parent) {
    const name = isTag(outer.firstChild) ? nameOf(state, outer.firstChild) : undefined;
    if (outer.name === 'JSXElement' && name)
      within.unshift({ name: name.text, at: outer.firstChild!.from });
  }
  const holds = heldBy(state, tag)?.map((held) => ({
    name: nameOf(state, held)!.text,
    at: held.from,
  }));
  return { name: nameOf(state, tag)!.text, at: tag.from, props, within, ...(holds && { holds }) };
}

/** The parts between an element's tags: nothing for a tag that is not closed yet. */
function between(tag: Node) {
  const parts: Node[] = [];
  let node = tag.nextSibling;
  for (; node && node.name !== 'JSXCloseTag'; node = node.nextSibling) parts.push(node);
  return node || tag.name === 'JSXSelfClosingTag' ? parts : undefined;
}
/** The tag an element starts with, when it has a name: a fragment has none. */
const tagOf = (state: EditorState, node: Node) => {
  const tag = node.name === 'JSXElement' ? node.firstChild : node;
  return isTag(tag) && nameOf(state, tag) ? tag : undefined;
};
/** The elements an element holds, and nothing when it holds code or a fragment too. */
function heldBy(state: EditorState, tag: Node) {
  const parts = between(tag)?.filter((part) => part.name !== 'JSXText');
  if (!parts) return undefined;
  const tags = parts.map((part) => tagOf(state, part));
  return tags.every((held) => held !== undefined) ? tags : undefined;
}

/** A value as code, as a story's file would write it. */
function codeOf(value: unknown): string {
  if (typeof value === 'string')
    return /['\\\n]/.test(value) ? JSON.stringify(value) : `'${value}'`;
  if (value instanceof Date) return `new Date(${JSON.stringify(value.toISOString())})`;
  if (Array.isArray(value)) return `[${value.map(codeOf).join(', ')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value).map(
      ([key, item]) => `${/^[A-Za-z_$][\w$]*$/.test(key) ? key : codeOf(key)}: ${codeOf(item)}`,
    );
    return entries.length > 0 ? `{ ${entries.join(', ')} }` : '{}';
  }
  return JSON.stringify(value) ?? 'undefined';
}

/** An attribute as it is most often written: `disabled`, `size="sm"`, `count={3}`. Nothing for no value. */
function attributeCode(name: string, value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (value === true) return name;
  // Between quotes a string is as it is, but for what ends it, breaks it, or JSX reads as something else.
  if (typeof value === 'string' && !/["\n&]/.test(value)) return `${name}="${value}"`;
  return `${name}={${codeOf(value)}}`;
}

function attributeChange(
  state: EditorState,
  tag: Node,
  name: string,
  value: unknown,
): ChangeSpec | undefined {
  const written = attributesOf(tag);
  const attribute = written.find((attribute) => nameOfAttribute(state, attribute) === name);
  const code = attributeCode(name, value);
  if (attribute)
    return code === undefined
      ? // Out, with the room before it.
        { from: attribute.prevSibling!.to, to: attribute.to }
      : { from: attribute.from, to: attribute.to, insert: code };
  if (code === undefined) return undefined;
  // After what the tag has last, set off as that is: on a line of its own where the tag has one attribute a line.
  const end = tag.lastChild!;
  const last = end.name.endsWith('EndTag') ? end.prevSibling! : end;
  const room = written.length > 0 ? state.sliceDoc(last.prevSibling!.to, last.from) : ' ';
  return { from: last.to, insert: `${room.includes('\n') ? room : ' '}${code}` };
}

/** Text between the element's tags, in place of the text that is there. */
function contentChange(state: EditorState, tag: Node, value: unknown): ChangeSpec | undefined {
  if (typeof value !== 'string' && value !== undefined) return undefined;
  const text = value ?? '';
  // What JSX would read as code or as a tag is written as a string.
  const insert = /[{}<>&]/.test(text) ? `{${codeOf(text)}}` : text;
  const content = contentOf(state, tag);
  if (content) {
    // Elements and code between the tags are not text to write over.
    if (isOpaque(content.value)) return undefined;
    // The room around the text stays: it is how the code is laid out.
    const [, before, , after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(content.code)!;
    return { from: content.from + before.length, to: content.to - after.length, insert };
  }
  // A tag that closes itself gets a closing tag, once there is something to close around.
  const end = tag.lastChild!;
  if (end.name !== 'JSXSelfCloseEndTag' || insert === '') return undefined;
  return {
    from: end.prevSibling!.to,
    to: end.to,
    insert: `>${insert}</${nameOf(state, tag)!.text}>`,
  };
}

/**
 * The element a story's controls are of before a caret is anywhere: the first one that is the
 * story's component, by the name the code has it under, and else the first one.
 */
export function firstElement(text: string, name?: string): CodeElement | undefined {
  const state = read(text);
  let first: number | undefined;
  let named: number | undefined;
  tree(state).iterate({
    enter: ({ node }) => {
      const tag = isTag(node) ? nameOf(state, node) : undefined;
      if (tag) first ??= node.from;
      if (tag && tag.text === name) named ??= node.from;
      return named === undefined;
    },
  });
  const at = named ?? first;
  return at === undefined ? undefined : elementAt(state, at);
}

/** The code with this value for this prop of the element at `at`, or nothing when that is not something to write. `undefined` takes the prop out. */
export function withProp(text: string, at: number, name: string, value: unknown) {
  const state = read(text);
  const tag = tagAt(state, at);
  const changes =
    tag &&
    (name === 'children'
      ? contentChange(state, tag, value)
      : attributeChange(state, tag, name, value));
  return changes ? state.update({ changes }).state.doc.toString() : undefined;
}

/** The room a line starts with, up to `at`, and whether there is nothing else before `at` on it. */
function indentAt(state: EditorState, at: number) {
  const line = state.doc.lineAt(at);
  const room = /^\s*/.exec(line.text)![0];
  return { room, alone: at - line.from <= room.length };
}
/** Code of several lines, each after the first set in by `room`. */
const setIn = (code: string, room: string) => code.replaceAll('\n', `\n${room}`);

/**
 * The code with what the element at `at` holds changed: `take` of its elements out from the one
 * at `index` on, and `put` there in their place (after the last one, when `index` is their
 * number). `put` is code as `codeOf` of `shared/subcomponents.ts` writes it, and is laid out as
 * what stands around it: on lines of its own where the others are. Nothing when the element is
 * not one that holds elements only.
 */
export function withHeld(
  text: string,
  at: number,
  { index, take = 0, put }: { index: number; take?: number; put?: string },
) {
  const state = read(text);
  const tag = tagAt(state, at);
  const held = tag && heldBy(state, tag);
  if (!tag || !held) return undefined;
  const element = (node: Node) => (node.name === 'JSXSelfClosingTag' ? node : node.parent!);
  const first = held[index] && element(held[index]);
  const last = take > 0 && held[index + take - 1] && element(held[index + take - 1]);
  let changes: ChangeSpec;
  if (take > 0 && !(first && last)) return undefined;
  if (first && last) {
    // In the place of what is taken out; and with nothing to put, its line goes too.
    const { room, alone } = indentAt(state, first.from);
    const from = put === undefined && alone ? state.doc.lineAt(first.from).from - 1 : first.from;
    changes = { from: Math.max(from, tag.to), to: last.to, insert: put && setIn(put, room) };
  } else if (put === undefined) return undefined;
  else if (first) {
    const { room, alone } = indentAt(state, first.from);
    const after = alone ? `\n${room}` : '';
    changes = { from: first.from, insert: `${setIn(put, room)}${after}` };
  } else if (held.length > 0) {
    const before = element(held.at(-1)!);
    const { room, alone } = indentAt(state, before.from);
    changes = { from: before.to, insert: `${alone ? `\n${room}` : ''}${setIn(put, room)}` };
  } else {
    // The first thing it holds: on a line of its own, set in from the line its tag starts on.
    const { room } = indentAt(state, tag.from);
    const inner = `\n${room}  ${setIn(put, `${room}  `)}\n${room}`;
    const end = tag.lastChild!;
    if (tag.name === 'JSXSelfClosingTag')
      changes = {
        from: end.prevSibling!.to,
        to: end.to,
        insert: `>${inner}</${nameOf(state, tag)!.text}>`,
      };
    else {
      const content = contentOf(state, tag);
      if (!content) return undefined;
      // After the text it holds, when it holds any.
      const kept = content.code.trimEnd();
      changes = { from: content.from + kept.length, to: content.to, insert: inner };
    }
  }
  return state.update({ changes }).state.doc.toString();
}

/**
 * Whether code that is a function takes something: the story's args. A function that takes
 * nothing has all it draws written in it, as JSX has, and its controls are of its elements too.
 */
export function takesArgs(text: string): boolean {
  const state = read(text);
  // The code is one expression. A function inside it (a handler in JSX) has parameters of its own.
  const statement = tree(state).topNode.firstChild;
  // An arrow function is an expression, and `function () {}` on its own is a statement.
  const expression = statement?.name === 'ExpressionStatement' ? statement.firstChild : statement;
  const list =
    expression && /^(ArrowFunction|Function(Expression|Declaration))$/.test(expression.name)
      ? children(expression).find((node) => node.name === 'ParamList')
      : undefined;
  return list !== undefined && children(list).some(isCode);
}

/** The element at `at` of this code. */
export const elementOf = (text: string, at: number) => elementAt(read(text), at);
