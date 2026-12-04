// CSF4 for React: `definePreview`, `preview.meta`, `meta.story`. A project's preview file imports
// `definePreview` from here, and that import is how Turbobook knows the project is on React. What a
// story is, and its run, are the core's (`turbobook/preview`); this adds how React shows one, and the types.
import { Component, type ComponentProps, type ComponentType, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { definePreview as define, type Annotations as BaseAnnotations, type Args, type PreviewRenderer, type ProjectAnnotations, type Story as BaseStory, type StoryContext } from 'turbobook/preview';

export type { Args, Globals, Parameters, PlayContext, StoryContext } from 'turbobook/preview';
/**
 * `Story` is what the decorator wraps: the story itself, or the decorators inside this one. It is
 * rendered by the app's own React, whose element type this package cannot name, hence `any`.
 */
export type Decorator<TArgs = Args> = (Story: () => any, context: StoryContext<TArgs>) => ReactNode;

export type Annotations<TArgs = Args> = BaseAnnotations<TArgs> & {
  decorators?: Decorator<TArgs>[];
  render?: (args: TArgs, context: StoryContext<TArgs>) => ReactNode;
};

export type MetaInput<TComponent extends ComponentType<any>> = Annotations<ComponentProps<TComponent>> & {
  title?: string;
  component: TComponent;
};
export type StoryInput<TArgs = Args> = Annotations<TArgs> & { name?: string };

export type Story<TArgs = Args> = Omit<BaseStory, 'input' | 'extend'> & {
  input: StoryInput<TArgs>;
  extend(input: StoryInput<TArgs>): Story<TArgs>;
};

export type Meta<TComponent extends ComponentType<any>> = {
  input: MetaInput<TComponent>;
  story(input?: StoryInput<ComponentProps<TComponent>>): Story<ComponentProps<TComponent>>;
};

/**
 * The story page's half of an addon, for React: annotations like those of a preview file. An addon
 * whose decorators work with every renderer types its half with `PreviewAddon` of `turbobook/preview`.
 */
export type PreviewAddon = Annotations & ProjectAnnotations;
export type PreviewInput = PreviewAddon & {
  /**
   * The story page's halves of the project's addons. Each is a level of annotations outside this
   * file's own: its decorators go around the project's, its hooks before them (and, after a story,
   * after them), and what this file says goes over what it says.
   */
  addons?: (PreviewAddon | import('turbobook/preview').PreviewAddon)[];
};
export type Preview = {
  input: PreviewInput;
  meta<TComponent extends ComponentType<any>>(input: MetaInput<TComponent>): Meta<TComponent>;
};

export function definePreview(input: PreviewInput = {}): Preview {
  return define(react, input) as unknown as Preview;
}

class ErrorBoundary extends Component<{ children: ReactNode; onError: (error: Error) => void }, { failed: boolean }> {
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
