import {
  definePreview as define,
  type AddonTypes,
  type Annotations as BaseAnnotations,
  type Args,
  type PreviewAddon as BasePreviewAddon,
  type PreviewRenderer,
  type ProjectAnnotations,
  type Story as BaseStory,
  type StoryContext,
  type TypesOf,
} from 'turbobook/preview';
// CSF4 for Vue: `definePreview`, `preview.meta`, `meta.story`. A project's preview file imports
// `definePreview` from here, and that import is how Turbobook knows the project is on Vue. What a
// story is, and its run, are the core's (`turbobook/preview`); this adds how Vue shows one, and the types.
//
// A story's `render` and a decorator are render functions: they return what Vue's `h` makes. A
// decorator wraps `Story`, a component: `(Story) => h('div', { class: 'theme' }, h(Story))`.
import {
  camelize,
  createApp,
  h,
  shallowReactive,
  type App,
  type Component,
  type VNodeChild,
} from 'vue';

export type { Args, Globals, Parameters, PlayContext, StoryContext } from 'turbobook/preview';

/** `Story` is what the decorator wraps: the story itself, or the decorators inside this one. It is a component: `h(Story)`. */
export type Decorator<TArgs = Args> = (
  Story: Component,
  context: StoryContext<TArgs>,
) => VNodeChild;

/** `TTypes`: what the addons a preview file lists add to the types: the parameters they read. */
export type Annotations<TArgs = Args, TTypes extends AddonTypes = {}> = BaseAnnotations<
  TArgs,
  TTypes
> & {
  decorators?: Decorator<TArgs>[];
  render?: (args: TArgs, context: StoryContext<TArgs>) => VNodeChild;
};

/** The props of a component, as its args. A `.vue` file the type checker cannot read takes any args. */
export type PropsOf<TComponent> = TComponent extends new (...args: any) => { $props: infer P }
  ? unknown extends P
    ? Args
    : Omit<P, `$${string}` | 'class' | 'style' | 'key' | 'ref' | 'ref_for' | 'ref_key'>
  : TComponent extends (props: infer P, ...rest: any) => any
    ? P
    : Args;

export type MetaInput<TComponent, TTypes extends AddonTypes = {}> = Annotations<
  PropsOf<TComponent>,
  TTypes
> & {
  title?: string;
  component: TComponent;
};
export type StoryInput<TArgs = Args, TTypes extends AddonTypes = {}> = Annotations<
  TArgs,
  TTypes
> & { name?: string };

export type Story<TArgs = Args, TTypes extends AddonTypes = {}> = Omit<
  BaseStory,
  'input' | 'extend'
> & {
  input: StoryInput<TArgs, TTypes>;
  extend(input: StoryInput<TArgs, TTypes>): Story<TArgs, TTypes>;
};

export type Meta<TComponent, TTypes extends AddonTypes = {}> = {
  input: MetaInput<TComponent, TTypes>;
  /**
   * A story of its annotations, or of a function alone, which is its `render`: CSF4's short form,
   * `meta.story(() => h(Button, { primary: true }))`. Such a story takes no args, as it has none of its own.
   */
  story(
    input?: StoryInput<PropsOf<TComponent>, TTypes> | (() => VNodeChild),
  ): Story<PropsOf<TComponent>, TTypes>;
};

/** An addon's preview entry, for Vue: it may have decorators. One without needs no renderer, and is made with `definePreviewAddon` of `turbobook/preview`. */
export type PreviewAddon<TTypes extends AddonTypes = AddonTypes> = Annotations &
  BasePreviewAddon<TTypes>;
/** `definePreviewAddon` of `turbobook/preview`, for a preview entry that has a decorator or a `render`. */
export const definePreviewAddon = <TTypes extends AddonTypes = {}>(
  annotations: Annotations,
): PreviewAddon<TTypes> => annotations;

export type PreviewInput<TAddons extends readonly PreviewAddon<any>[] = PreviewAddon[]> =
  Annotations<Args, TypesOf<TAddons>> &
    ProjectAnnotations & {
      /** The preview entries of the addons, each as its addon's function gives it: `addons: [a11y()]`. */
      addons?: TAddons;
    };
export type Preview<TTypes extends AddonTypes = {}> = {
  input: PreviewInput<any>;
  meta<TComponent>(input: MetaInput<TComponent, TTypes>): Meta<TComponent, TTypes>;
};

export function definePreview<const TAddons extends readonly PreviewAddon<any>[] = []>(
  input: PreviewInput<TAddons> = {},
): Preview<TypesOf<TAddons>> {
  return define(vue, input) as unknown as Preview<TypesOf<TAddons>>;
}

/**
 * The args a component takes as slots, as in Storybook: every arg that is neither one of its props
 * nor a listener (`on…`). A slot is a function; a value is given as one.
 */
function slotsOf(args: Args, component: Component) {
  const declared = (component as { props?: string[] | Record<string, unknown> }).props;
  const props = new Set(
    (Array.isArray(declared) ? declared : Object.keys(declared ?? {})).map(camelize),
  );
  const slots = Object.entries(args).filter(([name]) => !props.has(name) && !/^on[A-Z]/.test(name));
  return Object.fromEntries(
    slots.map(([name, value]) => [name, typeof value === 'function' ? value : () => value]),
  );
}

/** An error in an event handler happened after the story was shown: it is what nobody caught, not a story that could not be shown. */
const inHandler = (info: string) => /event handler$|#runtime-[56]$/.test(info);

/** The story on a canvas: its app, its context, and the context its components read, which Vue watches. */
const shown = new WeakMap<HTMLElement, { app: App; context: StoryContext; live: StoryContext }>();

const vue: PreviewRenderer<VNodeChild> = {
  render: (args, { component }) =>
    h(component as Component, args, slotsOf(args, component as Component)),
  renderToCanvas(canvas, context, story, onError) {
    const before = shown.get(canvas);
    if (before?.context === context) {
      // The same story with other args or globals: Vue renders again what read them.
      before.live.args = context.args;
      before.live.globals = context.globals;
      return;
    }
    before?.app.unmount();
    // A copy whose own keys Vue watches: the run replaces `args` and `globals` whole.
    const live = shallowReactive({ ...context });
    const Story = story(live) as () => VNodeChild;
    const app = createApp({ render: () => h(Story) });
    let mounting = true;
    app.config.errorHandler = (error, _instance, info) => {
      const reason = error instanceof Error ? error : new Error(String(error));
      // While the story is put on the page, and whenever it renders, an error means nothing of it is shown, as React's error boundary has it.
      if (mounting || !inHandler(info)) onError(reason);
      // A click that throws is the window's: the run listens there for what nobody caught.
      else reportError(reason);
    };
    shown.set(canvas, { app, context, live });
    // Vue mounts at once: the story is on the page when this returns.
    app.mount(canvas);
    mounting = false;
  },
};
