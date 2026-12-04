// CSF4 for React: `definePreview`, `preview.meta`, `meta.story`. A story object carries everything
// it needs to render itself, through the imports of its own file. Nothing is injected.
import { Component, type ComponentProps, type ComponentType, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

import { meets } from '../shared/conditions.ts';
import type { Condition } from '../shared/contracts.ts';

export type Args = Record<string, any>;
export type Globals = Record<string, any>;
export type Parameters = Record<string, any>;
export type StoryContext<TArgs = Args> = { args: TArgs; globals: Globals; parameters: Parameters; canvasElement: HTMLElement };
/** What a story page is given by its URL: args that replace the story's own, and the globals. */
export type Input = { args?: Args; globals?: Globals };
export type Decorator<TArgs = Args> = (Story: ComponentType, context: Omit<StoryContext<TArgs>, 'canvasElement'>) => ReactNode;

export type Annotations<TArgs = Args> = {
  args?: Partial<TArgs>;
  argTypes?: Partial<Record<keyof TArgs & string, Record<string, unknown>>>;
  parameters?: Parameters;
  decorators?: Decorator<TArgs>[];
  tags?: string[];
  /** Preview file only: the toolbar menus, and what they start at. */
  globalTypes?: Record<string, Record<string, unknown>>;
  initialGlobals?: Record<string, unknown>;
  render?: (args: TArgs, context: Omit<StoryContext<TArgs>, 'canvasElement'>) => ReactNode;
  play?: (context: StoryContext<TArgs>) => void | Promise<void>;
};

export type MetaInput<TComponent extends ComponentType<any>> = Annotations<ComponentProps<TComponent>> & {
  title?: string;
  component: TComponent;
};
export type StoryInput<TArgs = Args> = Annotations<TArgs> & { name?: string };

export type Mounted = { update(input: Input): void; unmount(): void };

export type Story<TArgs = Args> = {
  input: StoryInput<TArgs>;
  /** The story's own annotations merged with those of its meta and its preview. */
  composed: { args: Args; argTypes: Record<string, Record<string, unknown>>; parameters: Parameters; tags: string[]; hasPlay: boolean };
  /** The preview file's own annotations: the outermost level. */
  project: Annotations;
  extend(input: StoryInput<TArgs>): Story<TArgs>;
  /** The args the story renders with: its own, then those of `input`, without those whose `if` does not hold. */
  args(input?: Input): Args;
  /** Renders the story into an element. */
  mount(element: HTMLElement, input?: Input, onError?: (error: Error) => void): Mounted;
  play(context: StoryContext<TArgs>): Promise<void>;
};

export type Meta<TComponent extends ComponentType<any>> = {
  input: MetaInput<TComponent>;
  story(input?: StoryInput<ComponentProps<TComponent>>): Story<ComponentProps<TComponent>>;
};

export type Preview = {
  input: Annotations;
  meta<TComponent extends ComponentType<any>>(input: MetaInput<TComponent>): Meta<TComponent>;
};

export function definePreview(input: Annotations = {}): Preview {
  return {
    input,
    meta: (metaInput) => ({ input: metaInput, story: (storyInput = {}) => defineStory([input, metaInput, storyInput], metaInput.component) }),
  };
}

class ErrorBoundary extends Component<{ children: ReactNode; onError?: (error: Error) => void }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError = (error: Error) => ({ error });
  componentDidCatch(error: Error) {
    this.props.onError?.(error);
  }
  render() {
    return this.state.error ? <pre style={{ color: '#c00', whiteSpace: 'pre-wrap' }}>{String(this.state.error.stack ?? this.state.error)}</pre> : this.props.children;
  }
}

/** `levels` runs from the outermost annotations (preview) to the innermost (story). */
function defineStory(levels: Annotations<any>[], component: ComponentType<any>): Story<any> {
  const merge = <K extends 'args' | 'argTypes' | 'parameters'>(key: K) => Object.assign({}, ...levels.map((level) => level[key]));
  const composed = {
    args: merge('args') as Args,
    argTypes: merge('argTypes') as Story['composed']['argTypes'],
    parameters: merge('parameters') as Parameters,
    tags: levels.flatMap((level) => level.tags ?? []),
    hasPlay: levels.some((level) => level.play),
  };
  // An action is named after the arg it is passed as.
  for (const [name, value] of Object.entries(composed.args)) {
    if (value?.isAction) value.actionName ??= name;
  }
  const render = levels.findLast((level) => level.render)?.render ?? ((args: Args) => createComponent(component, args));
  // The story's own decorators sit closest to the component.
  const decorators = levels.toReversed().flatMap((level) => level.decorators ?? []);
  const play = levels.findLast((level) => level.play)?.play;

  const resolve = ({ args: overrides, globals }: Input = {}) => {
    const args = { ...composed.args, ...overrides };
    return Object.fromEntries(Object.entries(args).filter(([name]) => meets(composed.argTypes[name]?.if as Condition | undefined, args, globals)));
  };

  const element = (input: Input = {}) => {
    const args = resolve(input);
    const context = { args, globals: input.globals ?? {}, parameters: composed.parameters };
    return decorators.reduce<ComponentType>((Inner, decorator) => () => decorator(Inner, context), () => render(args, context));
  };

  return {
    input: levels.at(-1)!,
    composed,
    project: levels[0],
    extend: (input) => defineStory([...levels, input], component),
    args: resolve,
    mount(target, input, onError) {
      const root = createRoot(target);
      const update = (next?: Input) => {
        const Decorated = element(next);
        root.render(
          <ErrorBoundary onError={onError}>
            <Decorated />
          </ErrorBoundary>,
        );
      };
      // The first render is there when this returns, so the page can measure it at once.
      flushSync(() => update(input));
      return { update, unmount: () => root.unmount() };
    },
    play: async (context) => {
      await play?.(context);
    },
  };
}

function createComponent(Target: ComponentType<any>, args: Args) {
  return <Target {...args} />;
}
