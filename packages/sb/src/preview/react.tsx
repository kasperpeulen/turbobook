// CSF4 for React: `definePreview`, `preview.meta`, `meta.story`. A story object carries everything
// it needs to render itself, through the imports of its own file. Nothing is injected.
import { Component, type ComponentProps, type ComponentType, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

export type Args = Record<string, any>;
export type Parameters = Record<string, any>;
export type StoryContext<TArgs = Args> = { args: TArgs; parameters: Parameters; canvasElement: HTMLElement };
export type Decorator<TArgs = Args> = (Story: ComponentType, context: Omit<StoryContext<TArgs>, 'canvasElement'>) => ReactNode;

export type Annotations<TArgs = Args> = {
  args?: Partial<TArgs>;
  argTypes?: Partial<Record<keyof TArgs & string, Record<string, unknown>>>;
  parameters?: Parameters;
  decorators?: Decorator<TArgs>[];
  tags?: string[];
  render?: (args: TArgs, context: Omit<StoryContext<TArgs>, 'canvasElement'>) => ReactNode;
  play?: (context: StoryContext<TArgs>) => void | Promise<void>;
};

export type MetaInput<TComponent extends ComponentType<any>> = Annotations<ComponentProps<TComponent>> & {
  title?: string;
  component: TComponent;
};
export type StoryInput<TArgs = Args> = Annotations<TArgs> & { name?: string };

export type Mounted = { update(args: Args): void; unmount(): void };

export type Story<TArgs = Args> = {
  input: StoryInput<TArgs>;
  /** The story's own annotations merged with those of its meta and its preview. */
  composed: { args: Args; argTypes: Record<string, Record<string, unknown>>; parameters: Parameters; tags: string[] };
  extend(input: StoryInput<TArgs>): Story<TArgs>;
  /** Renders the story into an element. `overrides` are args that replace the story's own. */
  mount(element: HTMLElement, overrides?: Args, onError?: (error: Error) => void): Mounted;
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
  };
  // An action is named after the arg it is passed as.
  for (const [name, value] of Object.entries(composed.args)) {
    if (value?.isAction) value.actionName ??= name;
  }
  const render = levels.findLast((level) => level.render)?.render ?? ((args: Args) => createComponent(component, args));
  // The story's own decorators sit closest to the component.
  const decorators = levels.toReversed().flatMap((level) => level.decorators ?? []);
  const play = levels.findLast((level) => level.play)?.play;

  const element = (args: Args) => {
    const context = { args, parameters: composed.parameters };
    return decorators.reduce<ComponentType>((Inner, decorator) => () => decorator(Inner, context), () => render(args, context));
  };

  return {
    input: levels.at(-1)!,
    composed,
    extend: (input) => defineStory([...levels, input], component),
    mount(target, overrides, onError) {
      const root = createRoot(target);
      const update = (next: Args = {}) => {
        const Decorated = element({ ...composed.args, ...next });
        root.render(
          <ErrorBoundary onError={onError}>
            <Decorated />
          </ErrorBoundary>,
        );
      };
      update(overrides);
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
