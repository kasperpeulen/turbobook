// The Vue renderer's half in Node: what a Vue component's props and events are, read from its types
// without running it. The plugin finds this file by following the preview file's import of
// `definePreview` to this package. It uses `vue-component-meta`, the Vue language tools' own reader,
// which Storybook's Vue renderer uses too.
//
// One checker per project, made from the project's folder and not from its tsconfig: a create-vue
// project's tsconfig has `files: []` and references, which the checker does not follow
// (vuejs/language-tools#3896). The checker keeps what it read; a file whose time changed since is
// handed to it again before it is asked.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import type { Prop, PropKind } from 'turbobook/contracts';
import type { Renderer } from 'turbobook/vite';
import { createCheckerByJson, type PropertyMetaSchema } from 'vue-component-meta';

type Checker = ReturnType<typeof createCheckerByJson>;
const checkers = new Map<string, { checker: Checker; seen: Map<string, number> }>();

function checkerOf(root: string) {
  let found = checkers.get(root);
  if (!found) {
    const checker = createCheckerByJson(
      root,
      {
        include: ['**/*.vue', '**/*.ts', '**/*.tsx'],
        exclude: ['node_modules', '**/*.stories.*', '**/*.docs.*'],
        compilerOptions: {
          strict: true,
          target: 'esnext',
          module: 'esnext',
          moduleResolution: 'bundler',
          jsx: 'preserve',
          skipLibCheck: true,
          allowImportingTsExtensions: true,
          noEmit: true,
        },
      },
      // The type of a prop as a tree (`'small' | 'large'` as its members): what its control is made from.
      { schema: true },
    );
    checkers.set(root, (found = { checker, seen: new Map() }));
  }
  // What changed on disk since the checker read it, inside the project's folder or outside it.
  // What is in `node_modules` (TypeScript's and Vue's own types) does not change.
  for (const file of found.checker.getProgram()?.getSourceFiles() ?? []) {
    const name = file.fileName.replace(/\.vue\.(ts|tsx|js)$/, '.vue');
    if (!path.relative(root, name).split(path.sep).includes('node_modules')) refresh(found, name);
  }
  return found;
}

/**
 * Hands the checker a file's text when its time on disk is not the one it was read at, or when
 * `add`: a file the checker has not read. A file it read by itself is taken as read now.
 */
function refresh(
  found: { checker: Checker; seen: Map<string, number> },
  file: string,
  add = false,
) {
  let time: number;
  try {
    time = statSync(file).mtimeMs;
  } catch {
    return;
  }
  if (add || (found.seen.has(file) && found.seen.get(file) !== time))
    found.checker.updateFile(file, readFileSync(file, 'utf8'));
  found.seen.set(file, time);
}

const unquote = (text: string) => text.replace(/^"(.*)"$/, '$1');

/** The kind of value a prop takes, from the checker's schema of its type. `undefined` is what an optional prop also takes, and says nothing. */
function kindOf(schema: PropertyMetaSchema): Pick<Prop, 'kind' | 'options'> {
  const all =
    typeof schema === 'object' && schema.kind === 'enum' ? (schema.schema ?? []) : [schema];
  const types = all.filter((type) => type !== 'undefined' && type !== 'null');
  const names = types.map((type) => (typeof type === 'string' ? type : type.kind));
  if (names.length > 0 && names.every((name) => /^".*"$/.test(name)))
    return { kind: 'enum', options: names.map(unquote) };
  if (names.length > 0 && names.every((name) => ['true', 'false', 'boolean'].includes(name)))
    return { kind: 'boolean' };
  if (names.length === 1 && ['string', 'number', 'boolean'].includes(names[0]))
    return { kind: names[0] as PropKind };
  if (names.length === 1 && ['array', 'object'].includes(names[0]))
    return { kind: names[0] as PropKind };
  if (names.length === 1 && (names[0] === 'event' || /=>/.test(names[0])))
    return { kind: 'function' };
  return { kind: 'other' };
}

const withoutUndefined = (type: string) => type.replace(/ \| undefined$/, '');

export default {
  async component(file, exportName, root) {
    const found = checkerOf(root);
    const { checker } = found;
    // A file made since the checker started, or one outside the project's folder, is not in its program yet.
    if (!checker.getProgram()?.getSourceFile(file)) refresh(found, file, true);
    const meta = checker.getComponentMeta(file, exportName);
    const props: Prop[] = meta.props
      // `key`, `ref`, `class` and the like: every component has them.
      .filter((prop) => !prop.global)
      .map((prop) => ({
        name: prop.name,
        description: prop.description,
        required: prop.required,
        type: withoutUndefined(prop.type),
        ...kindOf(prop.schema),
        defaultValue: prop.default,
      }));
    // An event is a listener prop, as a story writes it: `click` is `onClick`, and gets an action.
    const events: Prop[] = meta.events.map((event) => ({
      name: `on${event.name[0].toUpperCase()}${event.name.slice(1)}`,
      description: event.description,
      required: false,
      // Vue names an event's arguments as a tuple, `[id: number]`: the listener is what takes them.
      type: `(${event.type.replace(/^\[(.*)\]$/, '$1')}) => void`,
      kind: 'function',
    }));
    return { description: meta.description ?? '', props: [...props, ...events] };
  },
} satisfies Renderer;
