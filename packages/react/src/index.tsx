// CSF4 for React: `definePreview`, `preview.meta`, `meta.story`. A project's preview file imports
// `definePreview` from here, and that import is how Turbobook knows the project is on React. What a
// story is, and its run, are the core's (`turbobook/preview`); this adds how React shows one, and the types.
import { Component, type ComponentProps, type ComponentType, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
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

export type { Args, Globals, Parameters, PlayContext, StoryContext } from 'turbobook/preview';
/**
 * `Story` is what the decorator wraps: the story itself, or the decorators inside this one. It is
 * rendered by the app's own React, whose element type this package cannot name, hence `any`.
 */
export type Decorator<TArgs = Args> = (Story: () => any, context: StoryContext<TArgs>) => ReactNode;

/** `TTypes`: what the addons a preview file lists add to the types: the parameters they read. */
export type Annotations<TArgs = Args, TTypes extends AddonTypes = {}> = BaseAnnotations<
  TArgs,
  TTypes
> & {
  decorators?: Decorator<TArgs>[];
  render?: (args: TArgs, context: StoryContext<TArgs>) => ReactNode;
};

export type MetaInput<
  TComponent extends ComponentType<any>,
  TTypes extends AddonTypes = {},
> = Annotations<ComponentProps<TComponent>, TTypes> & {
  title?: string;
  component: TComponent;
};
export type StoryInput<TArgs = Args, TTypes extends AddonTypes = {}> = Annotations<
  TArgs,
  TTypes
> & { name?: string };

export type Story<
  TArgs = Args,
  TTypes extends AddonTypes = {},
  TMeta = Meta<ComponentType<any>, TTypes>,
> = Omit<BaseStory, 'input' | 'extend' | 'meta'> & {
  input: StoryInput<TArgs, TTypes>;
  /** The meta the story was made with, as in Storybook's CSF4: `Story.meta.input.decorators`. */
  meta: TMeta;
  extend(input: StoryInput<TArgs, TTypes>): Story<TArgs, TTypes, TMeta>;
};

export type Meta<TComponent extends ComponentType<any>, TTypes extends AddonTypes = {}> = {
  input: MetaInput<TComponent, TTypes>;
  /** A function is the story's `render`, as in Storybook's CSF4: `meta.story(() => <Button />)`. */
  story(
    input?:
      | StoryInput<ComponentProps<TComponent>, TTypes>
      | StoryInput<ComponentProps<TComponent>, TTypes>['render'],
  ): Story<ComponentProps<TComponent>, TTypes, Meta<TComponent, TTypes>>;
};

/** An addon's preview entry, for React: it may have decorators. One without needs no renderer, and is made with `definePreviewAddon` of `turbobook/preview`. */
export type PreviewAddon<TTypes extends AddonTypes = AddonTypes> = Annotations &
  BasePreviewAddon<TTypes>;
/** `definePreviewAddon` of `turbobook/preview`, for a preview entry that has a decorator or a `render`. */
export const definePreviewAddon = <TTypes extends AddonTypes = {}>(
  annotations: Annotations,
): PreviewAddon<TTypes> => annotations;

export type PreviewInput<TAddons extends readonly PreviewAddon<any>[] = PreviewAddon[]> =
  Annotations<Args, TypesOf<TAddons>> &
    ProjectAnnotations & {
      /**
       * The preview entries of the addons, each as its addon's function gives it: `addons: [a11y()]`.
       * Each is a level of annotations outside this file's own: its decorators go around the
       * project's, its hooks before them (and, after a story, after them), and what this file says
       * goes over what it says. They are for the stories made with this file. What an addon adds to
       * the types (the parameters it reads) is checked from here on: in this file, a meta and a story.
       */
      addons?: TAddons;
    };
export type Preview<TTypes extends AddonTypes = {}> = {
  input: PreviewInput<any>;
  meta<TComponent extends ComponentType<any>>(
    input: MetaInput<TComponent, TTypes>,
  ): Meta<TComponent, TTypes>;
};

export function definePreview<const TAddons extends readonly PreviewAddon<any>[] = []>(
  input: PreviewInput<TAddons> = {},
): Preview<TypesOf<TAddons>> {
  return define(react, input) as unknown as Preview<TypesOf<TAddons>>;
}

class ErrorBoundary extends Component<
  { children: ReactNode; onError: (error: Error) => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  componentDidCatch(error: Error) {
    this.props.onError(error);
  }
  // The page shows the error, as it shows every other way a story can fail.
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** One React root per element, for as long as the document lives. The next story replaces the last in one commit. */
const roots = new WeakMap<HTMLElement, Root>();
/** The components of a mounted story, by its context. */
const mounted = new WeakMap<StoryContext, ComponentType>();

const react: PreviewRenderer<ReactNode> = {
  render(args, { component }) {
    const Target = component as ComponentType<any>;
    return <Target {...args} />;
  },
  renderToCanvas(canvas, context, story, onError) {
    let root = roots.get(canvas);
    if (!root) roots.set(canvas, (root = createRoot(canvas)));
    let Mounted = mounted.get(context);
    const first = !Mounted;
    if (!Mounted) {
      // Made once per context, so showing it again renders the same components and their state stays.
      // Another context has other components: React takes the old story away and puts this one in.
      const Decorated = story(context);
      Mounted = () => (
        <ErrorBoundary onError={onError}>
          <Decorated />
        </ErrorBoundary>
      );
      mounted.set(context, Mounted);
    }
    const Shown = Mounted;
    // A story that arrives is committed before this returns: the caller reports what is on the page.
    // Shown again, it is React's to schedule: that may be asked from inside an effect of the story.
    if (first) flushSync(() => root!.render(<Shown />));
    else root.render(<Shown />);
  },
};
