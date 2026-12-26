// A run of a story: its loaders, its `beforeEach` hooks, the story shown, its play function, its
// `afterEach` hooks, and what each of those reports. This is the one place that knows that order.
// A story object calls it as `story.run(…)` (CSF4's `run`), and so does whoever runs a story: the
// story page, in a tab or in the manager's frame, and a test. See the order in `contracts.ts`.
//
// What a run changes in its document is what makes a story look as it does: the layout class and
// the painted globals on `body`, and the story itself in its canvas. Everything else of a document
// (which story it holds, how it gets another one, where an error is written) is its caller's.
import {
  APP_HEIGHT,
  reports,
  SHOWN_ONLY,
  type ErrorInfo,
  type PageState,
  type Prepared,
} from '../shared/contracts.ts';
import { encodeEach, report, storyShown } from './channel.ts';
import { runAfterEach, type Story, type StoryContext } from './csf.ts';
import { paint } from './globals.ts';

export type RunOptions = {
  /** Where the story is shown. */
  canvas: HTMLElement;
  /** The story's args and globals, as a URL has them: only what differs from the story's own. */
  state: Pick<PageState, 'storyId' | 'args' | 'globals'>;
  /** The story's name when its object has none of its own: the one its index gives it. */
  name: string;
  /** Stops the run as another run taking its place would: a test that timed out, or was stopped. */
  signal?: AbortSignal;
  /** When the run began for whoever asked: the times it reports are from here. By default, now. */
  since?: number;
  /** What has to be there before the story is shown: a static build's stylesheets of a story that arrived in place. */
  styled?: Promise<unknown>;
  /** Called when the story is put on the page, before it renders: the caller's own part of showing it. */
  onShow?: () => void;
  /** Called when the story has rendered. */
  onRendered?: () => void;
  /** Called when the run has failed, with what it says. `cover`: nothing of the story is on the page. */
  onFail?: (error: ErrorInfo, cover: boolean) => void;
};

/** A run under way, for its caller: it can be stopped, failed from outside, and shown again with other args. */
export type Running = {
  /** Resolves when the run does nothing any more, whichever way it ended. */
  ended: Promise<void>;
  /** The story is on the page, and no error is where it would be. */
  readonly mounted: boolean;
  readonly failed: boolean;
  /** The run has had its last step: it was played, or it failed. */
  readonly done: boolean;
  /** Another run takes this one's place: it stops at its next step and says nothing more. */
  stop(): void;
  /** The same story with other args or globals: it is shown again, and nothing else of the run happens again. */
  update(state: Pick<PageState, 'args' | 'globals'>): void;
  /** Says how tall the story is, when that or its window changed. */
  measure(): void;
  /** Says at which address the story is, when it is a whole app. */
  locate(): void;
};

/** What the `beforeEach` hooks of the last story of this document left to undo. The next run undoes it first. */
const cleanups: (() => unknown)[] = [];
/** The layout class on `body`. */
let layout = '';
/**
 * The run that is under way in this document. What nobody caught while it ran (a story that throws
 * on a click, a promise nobody waited for) is its failure, wherever the story runs. After it, it is
 * the console's; and an `AbortError` is a run being stopped.
 */
let active: { fail(reason: unknown): void } | undefined;
/** The run whose story is in this document. While the next one loads, that is the one before it. */
let shown: unknown;
let listening = false;
const uncaught = (reason: unknown) => {
  if (!active || (reason as { name?: string } | null)?.name === 'AbortError') return;
  active.fail(reason);
};

/** What an error says, as a report carries it. Chrome is given messages with the colour codes of a terminal: those go. */
// The escape that starts a colour code is a control character, and finding it is the point here.
const plain = (text: string) => text.replace(/\u001b\[[\d;]*m/g, '');
export function describe(reason: unknown): ErrorInfo {
  const { message, stack } =
    reason instanceof Error || (typeof reason === 'object' && reason && 'message' in reason)
      ? (reason as ErrorInfo)
      : { message: String(reason) };
  return { message: plain(String(message)), ...(stack && { stack: plain(stack) }) };
}

const prepare = (story: Story, name: string): Prepared => ({
  name: story.input.name ?? name,
  args: encodeEach(story.composed.args),
  argTypes: encodeEach(
    Object.fromEntries(
      Object.entries(story.composed.argTypes).map(([key, { mapping: _, ...declared }]) => [
        key,
        declared,
      ]),
    ),
  ) as Prepared['argTypes'],
  parameters: encodeEach(story.composed.parameters),
  tags: story.composed.tags,
  globals: encodeEach(story.composed.globals),
  tested: story.tested,
});

export function runStory(
  story: Story,
  {
    canvas,
    state,
    name,
    signal: told,
    since = performance.now(),
    styled,
    onShow,
    onRendered,
    onFail,
  }: RunOptions,
): Running {
  const abort = new AbortController();
  const { signal } = abort;
  const ms = () => Math.round(performance.now() - since);
  const body = canvas.ownerDocument.body;
  let context: StoryContext | undefined;
  let mounted = false;
  let failed = false;
  let done = false;
  /** Another run took this one's place. A run that failed is not that: its story can still be on the page, and grow. */
  let stopped = false;
  // Whoever asked stops the run as a run that takes its place would.
  const stopAsTold = () => ((stopped = true), abort.abort());
  if (told?.aborted) stopAsTold();
  else told?.addEventListener('abort', stopAsTold, { once: true });
  /** The state the run shows: what it was given, and what it was told since. */
  let current = { ...state };
  let measured = { height: 0, width: 0, window: 0 };

  /** A whole app is not in the element the story was given: it has a document, and a `<body>`, of its own. */
  const isApp = () => context !== undefined && context.canvasElement !== canvas;

  /** How tall the story is. A frame cannot size itself to its content, so the run says it. */
  const measure = () => {
    // Nothing to say before the story is there, or after another run took its place.
    if (!mounted || stopped) return;
    // The room around the element is the padding of the page's `<body>`.
    const { paddingTop, paddingBottom } = getComputedStyle(body);
    const height = isApp()
      ? APP_HEIGHT
      : Math.ceil(
          canvas.getBoundingClientRect().height +
            parseFloat(paddingTop) +
            parseFloat(paddingBottom),
        );
    // Of the whole window, with a scrollbar if it has one: whoever holds the frame knows it by that width.
    const { innerWidth: width, innerHeight: window } = canvas.ownerDocument.defaultView!;
    if (measured.height === height && measured.width === width && measured.window === window)
      return;
    report(reports.height, (measured = { height, width, window }));
  };

  const locate = () => {
    if (!mounted || stopped || !isApp()) return;
    const { pathname, search, hash } = canvas.ownerDocument.location;
    report(reports.address, { url: `${pathname}${search}${hash}` });
  };

  /**
   * The first failure of a run is its end: what is still playing stops at its next step. `cover`:
   * nothing of the story is where it would be. `test` is what the error says when it is the
   * story's test that failed: its play function or an `afterEach`.
   */
  const fail = (reason: unknown, cover: boolean, test?: ErrorInfo) => {
    // A run that failed says so once; one that another run replaced says nothing more.
    if (failed || signal.aborted) return;
    failed = done = true;
    over();
    // The reason says that the run failed, and was not replaced: its test then says what it had got to.
    abort.abort(reason);
    const error = test ?? describe(reason);
    report(reports.render, {
      phase: 'failed',
      status: 'error',
      error,
      ...(test && { during: 'play' as const }),
    });
    if (cover) mounted = false;
    onFail?.(error, cover);
  };

  const show = () => {
    if (!context) return;
    // From here on what nobody caught is this run's: until now it may have been the story's that was on the page.
    shown = self;
    if (!done && !signal.aborted) active = self;
    const next = `turbobook-${story.composed.parameters.layout ?? 'padded'}`;
    if (next !== layout) {
      if (layout) body.classList.remove(layout);
      body.classList.add((layout = next));
    }
    onShow?.();
    paint(context.globals, context.parameters);
    return story.render(canvas, context, (error) => fail(error, true));
  };

  async function execute() {
    // A host that shows the story to be read asks for the story, and not for its test (`SHOWN_ONLY`).
    const shownOnly = current.globals[SHOWN_ONLY] === true;
    // What a story is tested with, a story that has a test loads. It is on its way while the loaders run.
    const playing = story.tested && !shownOnly ? import('./play.ts') : undefined;
    playing?.catch(() => {});

    report(reports.prepared, prepare(story, name));

    // Every one runs, also after one that threw: what is left undone is the next story's to start with.
    let undone: { error: unknown } | undefined;
    for (const cleanup of cleanups.splice(0).reverse())
      await Promise.resolve()
        .then(cleanup)
        .catch((error) => void (undone ??= { error }));
    if (undone) throw undone.error;
    if (signal.aborted) return;

    const globals = story.globals(current.globals);
    context = {
      storyId: current.storyId,
      args: story.args(current.args, globals),
      globals,
      argTypes: story.composed.argTypes,
      parameters: story.composed.parameters,
      tags: story.composed.tags,
      loaded: {},
      canvasElement: canvas,
      component: story.component,
      abortSignal: signal,
    };
    await story.load(context);
    await story.beforeEach(context, cleanups);
    await styled;
    if (signal.aborted) return;

    const mount = async () => {
      // The story before this one stayed on the page until now. The renderer swaps the two.
      // One that takes a while is waited for, also by a run that takes this one's place: until then
      // it can still put something on the page.
      // Told other args or globals meanwhile, it shows those.
      let shownWith;
      do {
        shownWith = current;
        await show();
        signal.throwIfAborted();
      } while (shownWith !== current);
      mounted = true;
      onRendered?.();
      storyShown();
      locate();
      report(reports.render, { phase: 'rendered', ms: ms() });
      measure();
    };
    // A play function that takes `mount` goes first, and shows the story when it is ready to.
    if (!playing || !story.mountsItself) await mount();
    let failure: { error: unknown; says?: ErrorInfo } | undefined;
    if (playing) {
      const { play } = await playing;
      if (signal.aborted) return;
      failure = await play(story, context, {
        describe,
        mount: story.mountsItself ? mount : undefined,
      });
      if (signal.aborted) return;
    }
    // The `afterEach` hooks that take no tool are not the story's test: an addon's check of the
    // story is one. They see the story as its test left it, also when that failed.
    if (mounted && !shownOnly)
      await runAfterEach(story.afterEach.rest, context).catch(
        (error) => void (failure ??= { error }),
      );
    if (signal.aborted) return;
    if (failure) return fail(failure.error, !mounted, failure.says);
    // Every run that did not fail ends here, with or without a play function: a host waits for one phase.
    // What play did to the height, and where it went, is said before the run is said to be over.
    measure();
    locate();
    done = true;
    over();
    report(reports.render, { phase: 'played', ms: ms() });
  }

  const self = { fail: (reason: unknown) => fail(reason, !mounted) };
  /** The run is over or replaced: what is uncaught from here on is not its. */
  const over = () => void (active === self && (active = undefined));
  signal.addEventListener('abort', over, { once: true });
  // With no story of another run in the document, what nobody caught is this run's from its start.
  if (!shown) active = self;
  if (!listening) {
    listening = true;
    const view = canvas.ownerDocument.defaultView ?? window;
    view.addEventListener('error', (event) => uncaught(event.error ?? event.message));
    view.addEventListener('unhandledrejection', (event) => uncaught(event.reason));
  }

  const ended = execute().catch((error) => {
    // What a run throws after it was told to stop is the stopping.
    if (!signal.aborted) fail(error, !mounted);
  });

  return {
    ended,
    get mounted() {
      return mounted;
    },
    get failed() {
      return failed;
    },
    get done() {
      return done;
    },
    stop() {
      stopped = true;
      abort.abort();
    },
    update(next) {
      // A run that is still loading starts with these.
      current = { ...current, args: next.args, globals: next.globals };
      if (!context) return;
      context.globals = story.globals(current.globals);
      context.args = story.args(current.args, context.globals);
      if (mounted) void show();
    },
    measure,
    locate,
  };
}
