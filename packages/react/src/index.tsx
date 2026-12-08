// CSF4 for React: `definePreview`, `preview.meta`, `meta.story`. A project's preview file imports
// `definePreview` from here, and that import is how Turbobook knows the project is on React. What a
// story is, and its run, are the core's (`turbobook/preview`); this adds how React shows one, and the types.
import {
  Component,
  createElement,
  Fragment,
  type ComponentProps,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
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
  /**
   * How the component is put together of others, as the JSX of one that has all of them: elements
   * next to each other are each there once, in that order, `<Many>` once or more, `<OneOf>` one of
   * what it holds, `<Optional>` there or not (all three of this package), and a fragment is
   * a group. A tag gives what its component must be given, as an example. The controls of a
   * story's element offer what the tree says it can hold.
   */
  subcomponents?: ReactElement;
};
// What a meta's `subcomponents` is written with, next to the components themselves:
//
//     subcomponents: (
//       <ToggleGroup>
//         <Many>
//           <ToggleGroupItem value="item">Item</ToggleGroupItem>
//         </Many>
//       </ToggleGroup>
//     ),
//
// The server reads the tree from the story file's text (`story-index.ts` of the core), so these
// draw nothing: they are names.
type Marker = (props: { children: ReactNode }) => null;
/** Once or more: what it holds, as a row. */
export const Many: Marker = () => null;
/** One of what it holds. A fragment is a choice of several elements together. */
export const OneOf: Marker = () => null;
/** There or not: what it holds, together. */
export const Optional: Marker = () => null;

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

export type Meta<TComponent extends ComponentType<any>, TTypes extends AddonTypes = {}> = {
  input: MetaInput<TComponent, TTypes>;
  /**
   * A story of its annotations, or of a function alone, which is its `render`: CSF4's short form,
   * `meta.story(() => <Button primary />)`. Such a story takes no args, as it has none of its own.
   */
  story(
    input?: StoryInput<ComponentProps<TComponent>, TTypes> | (() => ReactNode),
  ): Story<ComponentProps<TComponent>, TTypes>;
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
  jsx: { createElement, Fragment },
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
