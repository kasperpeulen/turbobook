// CSF4 for React: `definePreview`, `preview.meta`, `meta.story`. A story object carries everything
// it needs to render itself, through the imports of its own file. Nothing is injected.
import { Component, type ComponentProps, type ComponentType, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';

import { compose, type Annotations as BaseAnnotations, type Args, type ProjectAnnotations, type Story as BaseStory, type StoryContext } from './csf.ts';

export type { Args, Globals, Parameters, PlayContext, StoryContext } from './csf.ts';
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

export type Story<TArgs = Args> = BaseStory & {
  input: StoryInput<TArgs>;
  extend(input: StoryInput<TArgs>): Story<TArgs>;
};

export type Meta<TComponent extends ComponentType<any>> = {
  input: MetaInput<TComponent>;
  story(input?: StoryInput<ComponentProps<TComponent>>): Story<ComponentProps<TComponent>>;
};

export type PreviewInput = Annotations & ProjectAnnotations;
export type Preview = {
  input: PreviewInput;
  meta<TComponent extends ComponentType<any>>(input: MetaInput<TComponent>): Meta<TComponent>;
};

export function definePreview(input: PreviewInput = {}): Preview {
  return {
    input,
    meta: (metaInput) => ({ input: metaInput, story: (storyInput = {}) => defineStory([input, metaInput, storyInput], metaInput.component) }),
  };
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

/** `levels` runs from the outermost annotations (preview) to the innermost (story). */
function defineStory(levels: [PreviewInput, ...Annotations<any>[]], component: ComponentType<any>): Story<any> {
  const render = levels.findLast((level) => level.render)?.render ?? ((args: Args) => createComponent(component, args));
  // The story's own decorators sit closest to the component.
  const decorators = levels.toReversed().flatMap((level) => level.decorators ?? []);

  return {
    ...compose(levels),
    input: levels.at(-1)!,
    extend: (input) => defineStory([...levels, input], component),
    render(target, context, onError) {
      let root = roots.get(target);
      if (!root) roots.set(target, (root = createRoot(target)));
      let Mounted = mounted.get(context);
      const first = !Mounted;
      if (!Mounted) {
        // Made once per context, so showing it again renders the same components and their state stays.
        // Another context has other components: React takes the old story away and puts this one in.
        const Decorated = decorators.reduce<() => ReactNode>((Inner, decorator) => () => decorator(Inner, context), () => render(context.args, context));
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
}

function createComponent(Target: ComponentType<any>, args: Args) {
  return <Target {...args} />;
}
