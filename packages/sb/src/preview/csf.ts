// What a CSF4 story is, apart from how a renderer shows it: its annotations merged with those of
// its meta and its preview, and the steps of its lifecycle. The semantics are Storybook's own
// (`composeStory` and `prepareStory`); what was left out is listed in the README.
import { meets } from '../shared/conditions.ts';
import { isOpaque, type DeclaredArgType, type ProjectFacts } from '../shared/contracts.ts';
import { takesMount } from './takes-mount.ts';

export type Args = Record<string, any>;
export type Globals = Record<string, any>;
export type Parameters = Record<string, any>;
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
  /** Aborted when another run takes the place of this one. */
  abortSignal: AbortSignal;
};

type Canvas = import('@testing-library/dom').BoundFunctions<typeof import('@testing-library/dom').queries>;
export type Step<TArgs = Args> = (label: string, body: (context: PlayContext<TArgs>) => unknown) => Promise<void>;
/**
 * What a play function and an `afterEach` get on top of the story's context. Everything here
 * belongs to one run and reports what it is asked to do as a step of that run (`play.ts`).
 */
export type PlayContext<TArgs = Args> = StoryContext<TArgs> & {
  /** Testing Library's queries, bound to the story's element. */
  canvas: Canvas;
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
};

type Cleanup = () => unknown;
type OneOrMore<T> = T | T[];

export type Annotations<TArgs = Args> = {
  args?: Partial<TArgs>;
  /** Each is an `ArgType`. Typed loosely: a panel reads keys the contract's shape does not name yet (`control.maxLength`, `table.readonly`). */
  argTypes?: Partial<Record<keyof TArgs & string, Record<string, unknown>>>;
  parameters?: Parameters;
  /** Globals a story sets for itself. They win over what the toolbar says. */
  globals?: Globals;
  tags?: string[];
  loaders?: OneOrMore<(context: StoryContext<TArgs>) => unknown>;
  /** Runs before the story is shown. What it returns runs when the story goes away. */
  beforeEach?: OneOrMore<(context: StoryContext<TArgs>) => void | Cleanup | Promise<void | Cleanup>>;
  play?: (context: PlayContext<TArgs>) => unknown;
  /**
   * Runs after the play function, with the story still on the page, also when the play function
   * failed. Not when the story was never shown or the run was stopped: what has to be undone in
   * any case is what a `beforeEach` returns.
   */
  afterEach?: OneOrMore<(context: PlayContext<TArgs>) => unknown>;
};

export type ProjectAnnotations = Annotations & Partial<Pick<ProjectFacts, 'globalTypes'>> & { initialGlobals?: Globals };

const isPlain = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;

/** Plain objects are merged key by key, all the way down. Anything else is replaced, and `undefined` changes nothing. */
const deepMerge = (target: Record<string, any>, source: Record<string, any> = {}) => {
  const out = { ...target };
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined) out[key] = isPlain(value) && isPlain(out[key]) ? deepMerge(out[key], value) : value;
  }
  return out;
};

/** `levels` runs from the outermost annotations (the preview) to the innermost (the story). */
export function compose(levels: [ProjectAnnotations, ...Annotations<any>[]]) {
  const [project] = levels;
  const all = <T>(pick: (level: Annotations) => OneOrMore<T> | undefined) => levels.flatMap((level) => [pick(level) ?? []].flat() as T[]);
  // A tag is taken away with `!tag`, and given back by a level after that: the last word counts.
  const tags = new Set<string>();
  for (const tag of all((level) => level.tags)) tag.startsWith('!') ? tags.delete(tag.slice(1)) : tags.add(tag);
  const composed = {
    args: Object.assign({}, ...levels.map((level) => level.args)) as Args,
    argTypes: levels.reduce((merged, level) => deepMerge(merged, level.argTypes), {}) as Record<string, ArgType>,
    parameters: levels.reduce((merged, level) => deepMerge(merged, level.parameters), {}) as Parameters,
    tags: [...tags],
    globals: Object.assign({}, ...levels.slice(1).map((level) => level.globals)) as Globals,
  };
  // A spy (`fn()` of `sb/test`) is named after the arg it is passed as.
  const spies = Object.entries(composed.args).filter(([, value]) => value?._isMockFunction);
  for (const [name, spy] of spies) spy.mockName(name);
  const play = levels.findLast((level) => level.play)?.play;
  const loaders = levels.map((level) => [level.loaders ?? []].flat());
  const beforeEach = all((level) => level.beforeEach);

  return {
    composed,
    /** What only the preview file knows. It is the same for every story. */
    project: { globalTypes: project.globalTypes ?? {}, initialGlobals: project.initialGlobals ?? {}, parameters: project.parameters ?? {} },
    play,
    /** The play function shows the story itself, so it is called before the story is on the page. */
    mountsItself: Boolean(play && takesMount(play)),
    /** The hooks that run after the play function, the story's own first: what was set up last is looked at first. */
    afterEach: all((level) => level.afterEach).reverse(),

    /**
     * The args a story is shown with. A marker for a value that could not leave the page is not an
     * override, and an arg whose `if` does not hold is not there.
     */
    args(overrides: Args, globals: Globals): Args {
      const all = { ...composed.args };
      for (const [name, value] of Object.entries(overrides)) if (!isOpaque(value)) all[name] = value;
      const args = Object.fromEntries(Object.entries(all).filter(([name]) => meets(composed.argTypes[name]?.if, all, globals)));
      const mapped = (mapping: Record<string, unknown>, value: unknown) => (String(value) in mapping ? mapping[String(value)] : value);
      for (const [name, { mapping }] of Object.entries(composed.argTypes)) {
        // Of a list, every item is mapped.
        if (mapping && name in args) args[name] = Array.isArray(args[name]) ? args[name].map((item: unknown) => mapped(mapping, item)) : mapped(mapping, args[name]);
      }
      return args;
    },
    globals: (fromUrl: Globals): Globals => ({ ...project.initialGlobals, ...fromUrl, ...composed.globals }),

    /** The preview's loaders, then the meta's, then the story's. Those of one level run together. */
    async load(context: StoryContext) {
      for (const level of loaders) {
        if (context.abortSignal.aborted) return;
        Object.assign(context.loaded, ...(await Promise.all(level.map((loader) => loader(context)))));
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
  /** Shows the story in `target`, or shows it again with what `context` now holds. One context is one mounted story. */
  render(target: HTMLElement, context: StoryContext, onError: (error: Error) => void): void;
};
