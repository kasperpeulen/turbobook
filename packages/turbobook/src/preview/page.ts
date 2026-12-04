// The script of a story page. The page's URL is its whole input: the story, its args and its
// globals. The page reads it when it loads, and takes every later URL its host navigates it to
// without loading again. Everything it has to say goes up through `channel.ts`.
import { encodeValue, parseStoryPageUrl, reports, SHOWN_ONLY, storyEntryUrl, storyPageUrl, type ErrorInfo, type PageState, type Prepared, type ProjectFacts, type StoryId } from '../shared/contracts.ts';
import { isPageState } from '../shared/navigate.ts';
import { answered, base, encodeEach, onProposal, report, sendKey, setState, startRun, storyShown } from './channel.ts';
import { runAfterEach, type Story, type StoryContext } from './csf.ts';
import { paint, withInitialGlobals } from './globals.ts';

/** `<story page>/entry.js`: the story, the title and name the index gives it, and in a static build its stylesheets. */
type Entry = { default: Story; title: string; name: string; css?: string[] };

type Run = {
  state: PageState;
  abort: AbortController;
  story?: Story;
  context?: StoryContext;
  /** The story is on the page, and no error is where it would be. */
  mounted: boolean;
  failed: boolean;
  /** What it failed with. */
  error?: unknown;
  /** The run has had its last step: it was played, or it failed. */
  done: boolean;
  /** Resolves when the run does nothing any more, whichever way it ended. */
  ended: Promise<void>;
};

/** How long a run that was told to stop may take, before the next one gets a fresh document instead. */
const STOP_MS = 100;

const root = document.getElementById('turbobook-root')!;
const errorElement = document.getElementById('turbobook-error')!;
let current: Run | undefined;
/** The run whose story is on the page. While the next one loads, that is the one before it. */
let shown: Run | undefined;
/** The page has asked the browser for a fresh document. Until that arrives, a navigation is the browser's too. */
let leaving = false;
/** What the `beforeEach` hooks of the last story left to undo. */
const cleanups: (() => unknown)[] = [];
/** Entries a hot update brought. The browser itself keeps answering with the first version of a URL. */
const updated = new Map<StoryId, Entry>();
const broken = new Set<StoryId>();
let layout = '';
/** The preview file of the stories this document holds: what that file itself said. */
let world: Story['preview'] | undefined;
let reportedProject = '';
/** The last error Vite's dev server sent, in this run. It says why a module did not load; the browser does not. */
let compileError: ErrorInfo | undefined;

async function load(storyId: StoryId): Promise<Entry> {
  const url = storyEntryUrl(storyPageUrl(base, { storyId, args: {}, globals: {} }));
  try {
    // The browser remembers a module that failed. Another query makes it ask again.
    const entry: Entry = updated.get(storyId) ?? (await import(/* @vite-ignore */ broken.has(storyId) ? `${url}?t=${Date.now()}` : url));
    broken.delete(storyId);
    // A document holds the stories of one preview file. What such a file brings is the page's for
    // good (a stylesheet, what an addon's half set up), and a story of another one did not ask for
    // it. It is said here, of every entry that loads, also when the run that asked for it was told
    // to stop meanwhile: its file's stylesheets came along all the same.
    if (world && world !== entry.default.preview) {
      fresh();
      return new Promise<never>(() => {});
    }
    world = entry.default.preview;
    return entry;
  } catch (error) {
    broken.add(storyId);
    // Vite's own message arrives over its socket, next to the failed request.
    if (import.meta.hot) await new Promise((resolve) => setTimeout(resolve, 50));
    throw compileError ?? error;
  }
}

/** A static build has a story's stylesheets as files. A fresh page links them; a story that arrives in place brings the list. */
const styles = (hrefs: string[] = []) =>
  Promise.all(
    hrefs
      .filter((href) => ![...document.querySelectorAll('link[rel="stylesheet"]')].some((link) => link.getAttribute('href') === href))
      .map((href) => new Promise((resolve) => document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href, onload: resolve, onerror: resolve })))),
  );

const prepare = (story: Story, name: string): Prepared => ({
  name: story.input.name ?? name,
  args: encodeEach(story.composed.args),
  argTypes: encodeEach(Object.fromEntries(Object.entries(story.composed.argTypes).map(([key, { mapping: _, ...declared }]) => [key, declared]))) as Prepared['argTypes'],
  parameters: encodeEach(story.composed.parameters),
  tags: story.composed.tags,
  globals: encodeEach(story.composed.globals),
  tested: story.tested,
});

function fresh() {
  leaving = true;
  location.reload();
}

/** What an error says, as a report carries it. Chrome is given messages with the colour codes of a terminal: those go. */
const plain = (text: string) => text.replace(/\u001b\[[\d;]*m/g, '');
function describe(reason: unknown): ErrorInfo {
  const { message, stack } = reason instanceof Error || (typeof reason === 'object' && reason && 'message' in reason) ? (reason as ErrorInfo) : { message: String(reason) };
  return { message: plain(String(message)), ...(stack && { stack: plain(stack) }) };
}

/** As the page shows it: the message, the place in the author's file, and the frames of the stack. */
const errorText = ({ message, stack = '', at }: ErrorInfo) =>
  [message, at && `at ${at.file}:${at.line}:${at.column}`, stack.split('\n').filter((line) => /^\s*at |@.*:\d+/.test(line)).join('\n')].filter(Boolean).join('\n\n');

/**
 * The first failure of a run is its end: what is still playing stops at its next step. `cover`
 * puts the error where the story would be. Without it the story is on the page and stays there,
 * with the error under it. `test` is what the error says when it is the story's test that failed:
 * its play function or an `afterEach`.
 */
function fail(run: Run, reason: unknown, cover: boolean, test?: ErrorInfo) {
  if (run !== current || run.failed) return;
  run.failed = run.done = true;
  run.error = reason;
  // The reason says that the run failed, and was not replaced: its test then says what it had got to.
  run.abort.abort(reason);
  const error = test ?? describe(reason);
  report(reports.render, { phase: 'failed', status: 'error', error, ...(test && { during: 'play' as const }) });
  if (cover) run.mounted = false;
  errorElement.textContent = errorText(error);
  errorElement.classList.toggle('under', !cover);
  errorElement.hidden = false;
  root.hidden = cover;
}

/** How tall the story is. A frame cannot size itself to its content, so the page says it. */
let measured: { run?: Run; height?: number; width?: number } = {};
function measure() {
  // Nothing to say before this run's story is there.
  if (!current?.mounted) return;
  const content = root.getBoundingClientRect().height;
  const style = getComputedStyle(document.body);
  const height = Math.ceil(content + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom));
  const width = document.documentElement.clientWidth;
  if (measured.run === current && measured.height === height && measured.width === width) return;
  measured = { run: current, height, width };
  report(reports.height, { height, width });
}
new ResizeObserver(measure).observe(root);

function show(run: Run) {
  const { story, context } = run;
  if (!story || !context) return;
  const next = `turbobook-${story.composed.parameters.layout ?? 'padded'}`;
  if (next !== layout) {
    if (layout) document.body.classList.remove(layout);
    document.body.classList.add((layout = next));
  }
  if (!run.failed) {
    errorElement.hidden = true;
    root.hidden = false;
  }
  root.inert = false;
  shown = run;
  paint(context.globals);
  story.render(root, context, (error) => fail(run, error, true));
}

/** One run of a story, from its first report to its last. See the order in `contracts.ts`. */
async function execute(run: Run, previous: Run | undefined) {
  const { signal } = run.abort;
  const started = performance.now();
  const ms = () => Math.round(performance.now() - started);
  report(reports.render, { phase: 'loading' });

  // A run that is told to stop while its story is still on its way has nothing to stop or undo: it ends there.
  const loading = load(run.state.storyId);
  loading.catch(() => {});
  const entry = await Promise.race([loading, new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))]);
  const story = (run.story = entry.default);
  // A story that shares its document with nothing gets a fresh one, unless this one still is.
  if (story.composed.parameters.isolate && previous) return fresh();

  // A host that shows the story to be read asks for the story, and not for its test (`SHOWN_ONLY`).
  const shownOnly = run.state.globals[SHOWN_ONLY] === true;
  // What a story is tested with, a story that has a test loads. It is on its way while the loaders run.
  const playing = story.tested && !shownOnly ? import('./play.ts') : undefined;
  playing?.catch(() => {});

  document.title = `${entry.title} / ${story.input.name ?? entry.name}`;
  report(reports.prepared, prepare(story, entry.name));
  const facts = encodeValue(story.project) as ProjectFacts;
  if (reportedProject !== JSON.stringify(facts)) {
    reportedProject = JSON.stringify(facts);
    report(reports.project, facts);
  }

  // The story before this one has to be over: its play function stopped, its hooks undone. One that
  // does not stop in time cannot be made to, so this story gets a document that never held it.
  if (previous && !(await Promise.race([previous.ended.then(() => true), new Promise<false>((resolve) => setTimeout(resolve, STOP_MS, false))]))) return fresh();
  if (signal.aborted) return;
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();

  const globals = story.globals(withInitialGlobals(run.state.globals));
  const context: StoryContext = (run.context = {
    storyId: run.state.storyId,
    args: story.args(run.state.args, globals),
    globals,
    argTypes: story.composed.argTypes,
    parameters: story.composed.parameters,
    tags: story.composed.tags,
    loaded: {},
    canvasElement: root,
    abortSignal: signal,
  });
  const styled = styles(entry.css);
  await story.load(context);
  await story.beforeEach(context, cleanups);
  await styled;
  if (signal.aborted) return;

  const mount = () => {
    // The story before this one stayed on the page until now. React swaps the two in one commit.
    show(run);
    if (run.failed) throw run.error;
    run.mounted = true;
    storyShown();
    report(reports.render, { phase: 'rendered', ms: ms() });
    measure();
  };
  // A play function that takes `mount` goes first, and shows the story when it is ready to.
  if (!playing || !story.mountsItself) mount();
  let failure: { error: unknown; says?: ErrorInfo } | undefined;
  if (playing) {
    const { play } = await playing;
    if (signal.aborted) return;
    failure = await play(story, context, { describe, mount: story.mountsItself ? mount : undefined });
    if (signal.aborted) return;
  }
  // The `afterEach` hooks that take no tool are not the story's test: an addon's check of the
  // story is one. They see the story as its test left it, also when that failed.
  if (run.mounted && !shownOnly) await runAfterEach(story.afterEach.rest, context).catch((error) => void (failure ??= { error }));
  if (signal.aborted) return;
  if (failure) return fail(run, failure.error, !run.mounted, failure.says);
  // Every run that did not fail ends here, with or without a play function: a host waits for one phase.
  // What play did to the height is said before the run is said to be over.
  measure();
  run.done = true;
  report(reports.render, { phase: 'played', ms: ms() });
}

function start(state: PageState) {
  const previous = current;
  previous?.abort.abort();
  compileError = undefined;
  // The story that is leaving stays on the page until the next one is ready, and takes no more input.
  if (shown) root.inert = true;
  const run: Run = (current = { state, abort: new AbortController(), mounted: false, failed: false, done: false, ended: Promise.resolve() });
  startRun(state);
  run.ended = execute(run, previous).catch((error) => {
    // What a run throws after it was told to stop is the stopping.
    if (!run.abort.signal.aborted) fail(run, error, !run.mounted);
  });
}

/** The same story with other args or globals: it is shown again, and nothing else of the run happens again. */
function update(state: PageState) {
  const run = current!;
  run.state = state;
  setState(state);
  // A run that is still loading starts with these.
  if (!run.story || !run.context) return;
  run.context.globals = run.story.globals(withInitialGlobals(state.globals));
  run.context.args = run.story.args(state.args, run.context.globals);
  if (run.mounted) show(run);
}

onProposal(update);

// The way down. The host navigates the page, and marks the navigation as its own (`navigate.ts`).
// Not intercepted, a navigation is the browser's: a fresh document.
window.navigation?.addEventListener('navigate', (event) => {
  // A page without a host made its own history with `showStory`: Back and Forward there are its own too.
  const own = isPageState(event.info) || (event.navigationType === 'traverse' && window.parent === window);
  if (!current || leaving || !event.canIntercept || !own) return;
  const next = parseStoryPageUrl(base, event.destination.url);
  if (!next) return;
  const reload = event.navigationType === 'reload';
  const sameStory = next.storyId === current.state.storyId;
  // A run that left nothing on the page has nothing to show again: it gets another try with its next state.
  const again = reload || (current.failed && !current.mounted);
  if (current.story?.composed.parameters.isolate && (!sameStory || again)) return;
  // Without these two, one change of an arg scrolls the story to the top and takes the focus out of its input.
  event.intercept({
    focusReset: 'manual',
    scroll: 'manual',
    async handler() {
      if (reload) start(current!.state);
      else if (!sameStory || again) start(next);
      else if (answered(storyPageUrl(base, next)) && storyPageUrl(base, next) !== storyPageUrl(base, current!.state)) update(next);
    },
  });
});

// A key the story did not use goes to the host, so its shortcuts work while the focus is in the story.
window.addEventListener('keydown', (event) => {
  // The element the key was pressed in, also inside a shadow root.
  const target = event.composedPath()[0];
  if (event.defaultPrevented || (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)))) return;
  sendKey(event);
});

// From here on a failure is this script's to report (before it, `fail.ts` did). What nobody caught
// while a run was under way is that run's failure. After it, it is the console's. And while the
// story before is still on the page it may be that story's: the run that is loading is not blamed.
function uncaught(reason: unknown) {
  if (!current || current.done || (shown && shown !== current) || (reason as { name?: string } | null)?.name === 'AbortError') return;
  fail(current, reason, !current.mounted);
}
if (window.__turbobookPage) window.__turbobookPage.started = true;
window.addEventListener('error', (event) => uncaught(event.error ?? event.message));
window.addEventListener('unhandledrejection', (event) => uncaught(event.reason));

/**
 * Dev only: an entry module calls this when a hot update has replaced it, because the story's file
 * or the preview file changed. The story on the page runs again in place. Another story's entry is
 * kept for when it is shown.
 */
export function hot(storyId: StoryId, entry: Entry) {
  updated.set(storyId, entry);
  if (current?.state.storyId !== storyId) return;
  // A preview file that was saved is still the same file: the story stays in its document.
  world = entry.default.preview;
  start(current.state);
}
if (import.meta.hot) {
  import.meta.hot.on('vite:error', ({ err }) => {
    compileError = { message: [err.message, err.id && `in ${err.id}`, err.frame].filter(Boolean).join('\n\n'), stack: err.stack };
  });
  // What failed may be fixed by what was just applied: a file that did not compile, a component that threw.
  import.meta.hot.on('vite:afterUpdate', () => current?.failed && start(current.state));
  import.meta.hot.on('vite:beforeFullReload', () => void (leaving = true));
}

const first = parseStoryPageUrl(base, location.href);
if (first) start(first);
