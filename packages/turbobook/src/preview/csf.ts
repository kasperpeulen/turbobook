// What a CSF4 story is, apart from how a renderer shows it: its annotations merged with those of
// its meta and its preview, and the steps of its lifecycle. The semantics are Storybook's own
// (`composeStory` and `prepareStory`); what was left out is listed in docs/reference.md.
import { meets } from '../shared/conditions.ts';
import {
  combineTags,
  deepMerge,
  DEFAULT_TAGS,
  isOpaque,
  type DeclaredArgType,
  type GlobalType,
  type ToolbarParameters,
} from '../shared/contracts.ts';
import { taken } from './takes.ts';

export type Args = Record<string, any>;
export type Globals = Record<string, any>;
export type Parameters = Record<string, any>;
/** The parameters the core itself reads. Every other key is an addon's, typed by its preview entry, or the project's own. */
export type CoreParameters = {
  /** How the story sits on its page. `padded` when nothing says so. */
  layout?: 'padded' | 'centered' | 'fullscreen';
  /** The story shares its document with no other story: it gets a fresh page. */
  isolate?: boolean;
} & ToolbarParameters;
/** What an addon adds to the types of a project that lists it in a preview file: the parameters it reads, by their key. */
export type AddonTypes = { parameters?: object };
/** `mapping` turns the value a control holds into the value the story gets. It never leaves the story page. */
export type ArgType = DeclaredArgType & { mapping?: Record<string, unknown> };

export type StoryContext<TArgs = Args> = {
  storyId: string;
  /** The story's own args, with the overrides of the page's URL on top. They change while the story is shown. */
  args: TArgs;
  /** The project's initial globals, then those of the page's URL, then the story's own. */
  globals: Globals;
  argTypes: Record<string, ArgType>;
  parameters: Parameters;
  tags: string[];
  /** What the loaders returned, merged. */
  loaded: Record<string, any>;
  canvasElement: HTMLElement;
  /** The meta's component, as in Storybook: what a renderer shows when the story has no `render` of its own. */
  component?: unknown;
  /** Aborted when another run takes the place of this one, and when the run has failed: its `reason` is then what it failed with. */
  abortSignal: AbortSignal;
};

type Canvas = import('@testing-library/dom').BoundFunctions<
  typeof import('@testing-library/dom').queries
>;
export type Step<TArgs = Args> = (
  label: string,
  body: (context: PlayContext<TArgs>) => unknown,
) => Promise<void>;
/**
 * What a play function and an `afterEach` get on top of the story's context. Everything here
 * belongs to one run and reports what it is asked to do as a step of that run (`play.ts`).
 */
export type PlayContext<TArgs = Args> = StoryContext<TArgs> & {
  /** Testing Library's queries, bound to the story's element. */
  canvas: Canvas;
  /** The same queries, bound to the whole page: for what a story draws outside its own element, as a menu, a tooltip and a dialog are. */
  screen: Canvas;
  userEvent: import('@testing-library/user-event').UserEvent;
  /** Vitest's `expect`, with Testing Library's matchers for the DOM. */
  expect: import('./expect.ts').Expect;
  /** A group of steps with a name. Groups nest. */
  step: Step<TArgs>;
  /**
   * Shows the story. A play function that takes it in its parameter, `({ mount }) => …`, is called
   * before the story is shown: it does what has to come first, and then calls `mount`.
   */
  mount: () => Promise<Canvas>;
  /**
   * Testing Library's `waitFor`: tries its callback until that does not throw. It is one step:
   * what the callback does while it is tried again and again is not a step of its own.
   */
  waitFor: typeof import('@testing-library/dom').waitFor;
  /** Vitest's `spyOn`, for this run: when the story goes, the method is the object's own again. */
  spyOn: typeof import('@vitest/spy').spyOn;
};

/** The tools: what the play context has on top of the story's. Each loads a library, and each reports steps. */
const TOOLS: Record<Exclude<keyof PlayContext, keyof StoryContext>, true> = {
  canvas: true,
  screen: true,
  userEvent: true,
  expect: true,
  step: true,
  mount: true,
  waitFor: true,
  spyOn: true,
};
/** Whether a hook takes a tool in its parameter: `({ canvas, expect }) => …`. One that takes its context whole may use them all. */
const takesTools = (hook: (...args: never[]) => unknown) => {
  const names = taken(hook);
  return !names || Object.keys(TOOLS).some((tool) => names.has(tool));
};

type Cleanup = () => unknown;
type OneOrMore<T> = T | T[];

export type Annotations<TArgs = Args, TTypes extends AddonTypes = {}> = {
  args?: Partial<TArgs>;
  /** Each is an `ArgType`. Typed loosely: a panel reads keys the contract's shape does not name yet (`control.maxLength`, `table.readonly`). */
  argTypes?: Partial<Record<keyof TArgs & string, Record<string, unknown>>>;
  /** Any key; the core's, and those of the addons the preview file lists, are checked. */
  parameters?: Parameters & CoreParameters & TTypes['parameters'];
  /** Globals a story sets for itself. They win over what the toolbar says. */
  globals?: Globals;
  tags?: string[];
  loaders?: OneOrMore<(context: StoryContext<TArgs>) => unknown>;
  /** Runs before the story is shown. What it returns runs when the story goes away. */
  beforeEach?: OneOrMore<
    (context: StoryContext<TArgs>) => void | Cleanup | Promise<void | Cleanup>
  >;
  play?: (context: PlayContext<TArgs>) => unknown;
  /**
   * Runs after the play function, with the story still on the page, also when the play function
   * failed. Not when the story was never shown or the run was stopped: what has to be undone in
   * any case is what a `beforeEach` returns.
   * A hook gets the tools it takes in its parameter, `({ canvas, expect }) => …`, and is then part
   * of the story's test. One that takes none (`({ parameters }) => …`) loads none and runs after
   * the test: an addon's check of the story is such a hook.
   */
  afterEach?: OneOrMore<AfterEach<TArgs>>;
};
type AfterEach<TArgs = Args> = (context: PlayContext<TArgs>) => unknown;

/**
 * A preview file's own annotations. `globalTypes` and `initialGlobals` are the project's tools: the
 * server reads them from the file's text (`plugin/project-tools.ts`), so they are written as literals.
 */
export type ProjectAnnotations = Annotations & {
  globalTypes?: Record<string, GlobalType>;
  initialGlobals?: Globals;
};
/**
 * An addon's preview entry: annotations like those of a preview file, which a preview file lists
 * in `addons`. They are the outermost level: the preview file's own go over them. Its tools are not
 * here but in its manager entry, and where a global starts is the project's to say: so no
 * `globalTypes` and no `initialGlobals`. `TTypes` is what the addon adds to the project's types; it
 * is for the type checker only, and nothing sets `types`.
 */
export type PreviewAddon<TTypes extends AddonTypes = AddonTypes> = Annotations & {
  readonly types?: TTypes;
};

/**
 * How an addon makes its preview entry, with the types it brings. The name and the shape are
 * Storybook's CSF4:
 *
 *     export default () => definePreviewAddon<{ parameters: { a11y?: A11yParameters } }>({ afterEach });
 *
 * A preview file lists it, `definePreview({ addons: [a11y()] })`, and from then on `parameters.a11y`
 * is checked there, in every `preview.meta()` and in every `meta.story()`. This one needs no
 * renderer; a preview entry with a decorator uses the one of its renderer (`@turbobook/react`).
 */
export const definePreviewAddon = <TTypes extends AddonTypes = {}>(
  annotations: Annotations,
): PreviewAddon<TTypes> => annotations;

type Intersect<U> = (U extends unknown ? (value: U) => void : never) extends (
  value: infer I,
) => void
  ? I
  : never;
/** The types the addons of a list add, as one. */
export type TypesOf<TAddons extends readonly PreviewAddon<any>[]> =
  Intersect<
    TAddons[number] extends PreviewAddon<infer TTypes> ? TTypes : never
  > extends infer TTypes extends AddonTypes
    ? TTypes
    : {};

/** Every hook runs, also after one that threw. The first error is the one that counts. */
export async function runAfterEach(hooks: AfterEach[], context: StoryContext) {
  let first: { error: unknown } | undefined;
  for (const hook of hooks) {
    if (context.abortSignal.aborted) return;
    // A hook that takes no tool is given none: it reads what a story's context has.
    await Promise.resolve(context as PlayContext)
      .then(hook)
      .catch((error) => void (first ??= { error }));
  }
  if (first) throw first.error;
}

/**
 * `levels` runs from the outermost annotations to the innermost (the story). The first
 * `projectLevels` of them are the project's: its addons, then its preview file.
 */
export function compose(levels: ProjectAnnotations[], projectLevels = 1) {
  const project = levels.slice(0, projectLevels);
  const initialGlobals: Globals = Object.assign(
    {},
    ...project.map((level) => level.initialGlobals),
  );
  const all = <T>(pick: (level: Annotations) => OneOrMore<T> | undefined) =>
    levels.flatMap((level) => [pick(level) ?? []].flat() as T[]);
  // A tag is taken away with `!tag`, and given back by a level after that: the last word counts.
  const tags = combineTags(...DEFAULT_TAGS, ...all((level) => level.tags));
  const composed = {
    args: Object.assign({}, ...levels.map((level) => level.args)) as Args,
    argTypes: levels.reduce((merged, level) => deepMerge(merged, level.argTypes), {}) as Record<
      string,
      ArgType
    >,
    parameters: levels.reduce(
      (merged, level) => deepMerge(merged, level.parameters),
      {},
    ) as Parameters,
    tags,
    globals: Object.assign(
      {},
      ...levels.slice(projectLevels).map((level) => level.globals),
    ) as Globals,
  };
  // A spy (`fn()` of `turbobook/test`) is named after the arg it is passed as.
  const spies = Object.entries(composed.args).filter(([, value]) => value?._isMockFunction);
  for (const [name, spy] of spies) spy.mockName(name);
  const play = levels.findLast((level) => level.play)?.play;
  const loaders = levels.map((level) => [level.loaders ?? []].flat());
  const beforeEach = all((level) => level.beforeEach);
  // The story's own first: what was set up last is looked at first.
  const afterEach = all((level) => level.afterEach).reverse();

  return {
    composed,
    /** What the preview file itself said: the same object for every story that was made with that file. */
    preview: levels[projectLevels - 1],
    play,
    /** The play function shows the story itself, so it is called before the story is on the page. */
    mountsItself: Boolean(play && taken(play)?.has('mount')),
    /**
     * The hooks that run after the play function. `test`: those that take a tool, which are part
     * of the story's test, as only they can have steps. `rest`: the others, which run after it.
     */
    afterEach: {
      test: afterEach.filter(takesTools),
      rest: afterEach.filter((hook) => !takesTools(hook)),
    },
    /** The story has a test: a play function, or an `afterEach` that takes a tool. Only then are the tools loaded. */
    tested: Boolean(play) || afterEach.some(takesTools),

    /**
     * The args a story is shown with. A marker for a value that could not leave the page is not an
     * override, and an arg whose `if` does not hold is not there.
     */
    args(overrides: Args, globals: Globals): Args {
      const all = { ...composed.args };
      for (const [name, value] of Object.entries(overrides))
        if (!isOpaque(value)) all[name] = value;
      const args = Object.fromEntries(
        Object.entries(all).filter(([name]) => meets(composed.argTypes[name]?.if, all, globals)),
      );
      const mapped = (mapping: Record<string, unknown>, value: unknown) =>
        String(value) in mapping ? mapping[String(value)] : value;
      for (const [name, { mapping }] of Object.entries(composed.argTypes)) {
        // Of a list, every item is mapped.
        if (mapping && name in args)
          args[name] = Array.isArray(args[name])
            ? args[name].map((item: unknown) => mapped(mapping, item))
            : mapped(mapping, args[name]);
      }
      return args;
    },
    /** The globals of the tools of the project and its addons. The others are the core's (a background, the step debugger). */
    projectGlobals: [...new Set(project.flatMap((level) => Object.keys(level.globalTypes ?? {})))],
    globals: (fromUrl: Globals): Globals => ({
      ...initialGlobals,
      ...fromUrl,
      ...composed.globals,
    }),

    /** The preview's loaders, then the meta's, then the story's. Those of one level run together, and all of them are over before one that failed is said: what is still busy can write. */
    async load(context: StoryContext) {
      for (const level of loaders) {
        if (context.abortSignal.aborted) return;
        const results = await Promise.allSettled(level.map(async (loader) => loader(context)));
        for (const result of results) {
          if (result.status === 'rejected') throw result.reason;
          Object.assign(context.loaded, result.value);
        }
      }
    },
    /** One after the other, outermost first. Every cleanup is handed over as soon as it exists, so a hook that throws leaves none behind. */
    async beforeEach(context: StoryContext, cleanups: Cleanup[]) {
      // A run starts with spies that were never called. What a spy was taught to answer, it keeps.
      for (const [, spy] of spies) spy.mockClear();
      for (const hook of beforeEach) {
        if (context.abortSignal.aborted) return;
        const cleanup = await hook(context);
        if (typeof cleanup === 'function') cleanups.push(cleanup);
      }
    },
  };
}

/** What the story page needs of a story, whatever renders it. */
export type Story = ReturnType<typeof compose> & {
  input: { name?: string };
  /** The meta's component. */
  component?: unknown;
  /** Other args, or another global of the project's, are another run of the story (`PreviewRenderer`). */
  startsOver?: boolean;
  /** Shows the story in `target`, or shows it again with what `context` now holds. One context is one mounted story. A promise: the story is there once it resolves. */
  render(
    target: HTMLElement,
    context: StoryContext,
    onError: (error: Error) => void,
  ): void | Promise<void>;
  /**
   * Runs the story in `canvas`: its loaders, its `beforeEach` hooks, the story shown, its play
   * function, its `afterEach` hooks, each reporting what it does (`run.ts`). CSF4's `run`. The story
   * page calls it, and so does a test: there is no other way a story runs.
   */
  run(options: import('./run.ts').RunOptions): import('./run.ts').Running;
};
