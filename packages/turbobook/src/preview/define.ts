// CSF4 apart from any renderer: `definePreview`, `preview.meta`, `meta.story`. A story object carries
// everything it needs to run itself, through the imports of its own file. Nothing is injected.
//
// A renderer (`@turbobook/react`, `@turbobook/vue`) is the package a preview file imports
// `definePreview` from. It calls this one with itself, and adds the types of its framework. What it
// adds to a story is how the story is shown: everything else of a story, its run included, is here.
import {
  compose,
  type Annotations,
  type Args,
  type ProjectAnnotations,
  type Story as BaseStory,
  type StoryContext,
} from './csf.ts';
import { runStory } from './run.ts';

/**
 * `Story` is what the decorator wraps: the story itself, or the decorators inside this one. It is a
 * component of the renderer (`<Story />` in React, `h(Story)` in Vue), and calling it gives what it shows.
 */
export type Decorator<TArgs = Args, TElement = unknown> = (
  Story: () => TElement,
  context: StoryContext<TArgs>,
) => TElement;

/** Annotations with what only a renderer can show: a `render` of the story's own, and decorators. */
export type RenderAnnotations<TArgs = Args, TElement = unknown> = Annotations<TArgs> & {
  decorators?: Decorator<TArgs, TElement>[];
  render?: (args: TArgs, context: StoryContext<TArgs>) => TElement;
};

/** What a renderer says of a story it has nothing for. */
export const NOTHING_TO_SHOW =
  'This story has nothing to show. Give its meta a `component`, or give the story a `render`.';

/** How a renderer shows a story. The names are Storybook's. */
export type PreviewRenderer<TElement = unknown> = {
  /**
   * A story is made by its hooks as much as by its args: a whole app shows what a `beforeEach` put
   * in its database. So other args, or another global of the project's (who is logged in), run the
   * story again from its start, instead of showing it again as it is.
   */
  startsOver?: boolean;
  /** What a story shows that has no `render` of its own: its component (`context.component`), given its args. */
  render(args: Args, context: StoryContext): TElement;
  /**
   * Shows a story in `canvas`. `story(context)` makes it: the story's render inside its decorators,
   * as a component of the renderer that reads what `context` holds. A story that arrives is on the
   * page when this returns, or when the promise it returns resolves (a whole app has to load): the
   * run reports it as rendered and measures it right after. Called again with the same context when
   * that holds other args or globals: the story is shown again, as it is, when the renderer
   * schedules it. Another context is another story, or the same one run again: it takes the place
   * of the one before. What fails while the story is shown goes to `onError`, and nothing of the
   * story is then shown.
   */
  renderToCanvas(
    canvas: HTMLElement,
    context: StoryContext,
    story: (context: StoryContext) => () => TElement,
    onError: (error: Error) => void,
  ): void | Promise<void>;
};

type Level = ProjectAnnotations & Pick<RenderAnnotations<any, any>, 'decorators' | 'render'>;
export type PreviewInput = Level & {
  /**
   * The story page's halves of the project's addons. Each is a level of annotations outside this
   * file's own: its decorators go around the project's, its hooks before them (and, after a story,
   * after them), and what this file says goes over what it says.
   */
  addons?: readonly Level[];
};
export type Story = BaseStory & {
  input: Level & { name?: string };
  extend(input: Level & { name?: string }): Story;
};
export type Meta = {
  input: Level & { title?: string; component?: unknown };
  story(input?: Level & { name?: string }): Story;
};
export type Preview = {
  input: PreviewInput;
  meta(input: Meta['input']): Meta;
};

export function definePreview(renderer: PreviewRenderer<any>, input: PreviewInput = {}): Preview {
  const project: Level[] = [...(input.addons ?? []), input];
  return {
    input,
    meta: (metaInput) => ({
      input: metaInput,
      story: (storyInput = {}) =>
        defineStory(renderer, project, [metaInput, storyInput], metaInput.component),
    }),
  };
}

/** `project`: the levels of the project, outermost first: its addons, then its preview file. `own`: the meta, then the story, and what extends it. */
function defineStory(
  renderer: PreviewRenderer<any>,
  project: Level[],
  own: Level[],
  component: unknown,
): Story {
  const levels = [...project, ...own];
  const render = levels.findLast((level) => level.render)?.render ?? renderer.render;
  // The story's own decorators sit closest to the component.
  const decorators = levels.toReversed().flatMap((level) => level.decorators ?? []);
  const decorated = (context: StoryContext) =>
    decorators.reduce<() => unknown>(
      (Inner, decorator) => () => decorator(Inner, context),
      () => render(context.args, context),
    );

  const story: Story = {
    ...compose(levels, project.length),
    component,
    startsOver: renderer.startsOver,
    input: own.at(-1)!,
    extend: (input) => defineStory(renderer, project, [...own, input], component),
    // The run is the same for every renderer (`run.ts`): what a renderer adds is how the story is shown.
    run: (options) => runStory(story, options),
    render: (canvas, context, onError) =>
      renderer.renderToCanvas(canvas, context, decorated, onError),
  };
  return story;
}
