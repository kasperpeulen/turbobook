// CSF4 for React: `definePreview`, `preview.meta`, `meta.story`. A story object carries everything
// it needs to render itself, through the imports of its own file. Nothing is injected.
import { Component, type ComponentProps, type ComponentType, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';

import { compose, type Annotations as BaseAnnotations, type Args, type ProjectAnnotations, type Story as BaseStory, type StoryContext } from './csf.ts';
import { runStory } from './run.ts';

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

/**
 * The story page's half of an addon, for React: annotations like those of a preview file. An addon
 * that is no decorator needs no renderer, and types its half with `PreviewAddon` of `turbobook/preview`.
 */
export type PreviewAddon = Annotations & ProjectAnnotations;
export type PreviewInput = PreviewAddon & {
  /**
   * The story page's halves of the project's addons. Each is a level of annotations outside this
   * file's own: its decorators go around the project's, its hooks before them (and, after a story,
   * after them), and what this file says goes over what it says.
   */
  addons?: PreviewAddon[];
};
export type Preview = {
  input: PreviewInput;
  meta<TComponent extends ComponentType<any>>(input: MetaInput<TComponent>): Meta<TComponent>;
};

export function definePreview(input: PreviewInput = {}): Preview {
  const project: PreviewAddon[] = [...(input.addons ?? []), input];
  return {
    input,
    meta: (metaInput) => ({ input: metaInput, story: (storyInput = {}) => defineStory(project, [metaInput, storyInput], metaInput.component) }),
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

/** `project`: the levels of the project, outermost first: its addons, then its preview file. `own`: the meta, then the story, and what extends it. */
function defineStory(project: PreviewAddon[], own: Annotations<any>[], component: ComponentType<any>): Story<any> {
  const levels: PreviewAddon[] = [...project, ...own];
  const render = levels.findLast((level) => level.render)?.render ?? ((args: Args) => createComponent(component, args));
  // The story's own decorators sit closest to the component.
  const decorators = levels.toReversed().flatMap((level) => level.decorators ?? []);

  const story: Story<any> = {
    ...compose(levels, project.length),
    input: own.at(-1)!,
    extend: (input) => defineStory(project, [...own, input], component),
    // The run is the same for every renderer (`run.ts`): what a renderer adds is `render`.
    run: (options) => runStory(story, options),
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
  return story;
}

function createComponent(Target: ComponentType<any>, args: Args) {
  return <Target {...args} />;
}
