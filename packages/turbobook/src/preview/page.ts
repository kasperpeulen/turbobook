// The script of a story page. The page's URL is its whole input: the story, its args and its
// globals. The page reads it when it loads, and takes every later URL its host navigates it to
// without loading again. Everything it has to say goes up through `channel.ts`.
//
// The page holds a story and gets the next one; the story runs itself (`story.run`, `run.ts`), as
// it does in a test. What is the page's own is its document: which story it holds, the run that is
// replaced, where an error is written, hot updates.
import {
  parseStoryPageUrl,
  reports,
  storyEntryUrl,
  storyPageUrl,
  type ErrorInfo,
  type PageState,
  type StoryId,
} from '../shared/contracts.ts';
import { isPageState } from '../shared/navigate.ts';
import { base, report, sendKey, setState, startRun } from './channel.ts';
import type { Story } from './csf.ts';
import type { Editable, Scope } from './edit.ts';
import { describe, type Running } from './run.ts';

/**
 * `<story page>/entry.js`: the story, the title and name the index gives it, and in a static build
 * its stylesheets. A story whose code can be edited has two things more (`edit.ts`): `scope`, what
 * its file imports, and `edit`, the file's text.
 */
type Entry = {
  default: Story;
  title: string;
  name: string;
  css?: string[];
  exportName: string;
  scope?: () => Promise<Scope>;
  edit?: () => Promise<Editable>;
};

/** A story this page holds: from loading its entry to the end of its run. */
type Run = {
  state: PageState;
  /** Told to stop while the story was still on its way: there is nothing to run. */
  abort: AbortController;
  story?: Story;
  /** The story's run, once its entry is there. */
  running?: Running;
  /** Its entry did not load: there was never a story to run. */
  unloaded?: boolean;
  /** Resolves when nothing of it is under way any more, whichever way it ended. */
  ended: Promise<void>;
};
const mounted = (run?: Run) => Boolean(run?.running?.mounted);
const failed = (run?: Run) => Boolean(run?.unloaded || run?.running?.failed);
const done = (run?: Run) => Boolean(run?.unloaded || run?.running?.done);

/** How long a run that was told to stop may take, before the next one gets a fresh document instead. */
const STOP_MS = 100;

const root = document.getElementById('turbobook-root')!;
const errorElement = document.getElementById('turbobook-error')!;
let current: Run | undefined;
/** The run whose story is on the page. While the next one loads, that is the one before it. */
let shown: Run | undefined;
/** The page has asked the browser for a fresh document. Until that arrives, a navigation is the browser's too. */
let leaving = false;
/** Entries a hot update brought. The browser itself keeps answering with the first version of a URL. */
const updated = new Map<StoryId, Entry>();
const broken = new Set<StoryId>();
/** The preview file of the stories this document holds: what that file itself said. */
let world: Story['preview'] | undefined;
/** The last error Vite's dev server sent, in this run. It says why a module did not load; the browser does not. */
let compileError: ErrorInfo | undefined;
/** Dev only: how many hot updates came. One that came while an entry loaded can fix what it failed on. */
let updates = 0;

async function load(storyId: StoryId): Promise<Entry> {
  const url = storyEntryUrl(storyPageUrl(base, { storyId, args: {}, globals: {} }));
  const before = updates;
  try {
    // The browser remembers a module that failed. Another query makes it ask again.
    const entry: Entry =
      updated.get(storyId) ??
      (await import(/* @vite-ignore */ broken.has(storyId) ? `${url}?t=${Date.now()}` : url));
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
    // A hot update came while the entry loaded: what it imported can be older than the save the
    // update is of (a new piece of a docs page that asked for its file first). Once more.
    if (updates !== before) return load(storyId);
    throw compileError ?? error;
  }
}

/**
 * A state as this page takes it. Code in a URL is run only when the page's host says the same: the
 * manager writes the code it sends on the frame it sends it to (`data-code`), where only a page of
 * this origin can write. A link someone made up has no such host: opened in a tab of its own,
 * framed by another site, or put into the manager's frame from outside, it is the story as its
 * file has it. So a link can run nothing here that its maker could not already run.
 */
function taken(state: PageState | null): PageState | null {
  if (state?.code === undefined) return state;
  let vouched: string | undefined;
  try {
    vouched = window.frameElement?.getAttribute('data-code') ?? undefined;
  } catch {
    // A host of another origin.
  }
  const { code, ...rest } = state;
  return vouched === code ? state : rest;
}

/**
 * The story a state asks for: the one of its file, or, with `code`, that file compiled here with
 * the edit in the story's place. Both are the same kind of thing to everything after this.
 */
async function loadStory({ storyId, code }: PageState): Promise<Entry> {
  const entry = await load(storyId);
  if (code === undefined) return entry;
  const { scope, edit } = entry;
  if (!scope || !edit)
    throw new Error(`${entry.title} / ${entry.name} has no code that can be edited.`);
  const [{ editedStory }, editable] = await Promise.all([import('./edit.ts'), edit()]);
  return { ...entry, default: await editedStory(editable, await scope(), entry.exportName, code) };
}

/** A static build has a story's stylesheets as files. A fresh page links them; a story that arrives in place brings the list. */
const styles = (hrefs: string[] = []) =>
  Promise.all(
    hrefs
      .filter(
        (href) =>
          ![...document.querySelectorAll('link[rel="stylesheet"]')].some(
            (link) => link.getAttribute('href') === href,
          ),
      )
      .map(
        (href) =>
          new Promise((resolve) =>
            document.head.append(
              Object.assign(document.createElement('link'), {
                rel: 'stylesheet',
                href,
                onload: resolve,
                onerror: resolve,
              }),
            ),
          ),
      ),
  );

function fresh() {
  leaving = true;
  location.reload();
}

/** As the page shows it: the message, the place in the author's file, and the frames of the stack. */
const errorText = ({ message, stack = '', at }: ErrorInfo) =>
  [
    message,
    at && `at ${at.file}:${at.line}:${at.column}`,
    stack
      .split('\n')
      .filter((line) => /^\s*at |@.*:\d+/.test(line))
      .join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');

/** What a failed run says, on the page. `cover`: nothing of the story is on the page, so the error is where it would be. */
function showError(error: ErrorInfo, cover: boolean) {
  errorElement.textContent = errorText(error);
  errorElement.classList.toggle('under', !cover);
  errorElement.hidden = false;
  root.hidden = cover;
}

/** A run that failed before it had a story to run: its entry did not load. */
function failLoading(run: Run, reason: unknown) {
  if (run !== current || run.unloaded) return;
  run.unloaded = true;
  const error = describe(reason);
  report(reports.render, { phase: 'failed', status: 'error', error });
  showError(error, true);
}

new ResizeObserver(() => current?.running?.measure()).observe(root);

/** A story this page holds: its entry loaded, then its run. See the order in `contracts.ts`. */
async function execute(run: Run, previous: Run | undefined) {
  const { signal } = run.abort;
  const started = performance.now();
  report(reports.render, { phase: 'loading' });

  // A run that is told to stop while its story is still on its way has nothing to stop or undo: it ends there.
  const loading = loadStory(run.state);
  loading.catch(() => {});
  const entry = await Promise.race([
    loading,
    new Promise<never>((_, reject) =>
      signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
    ),
  ]);
  const story = (run.story = entry.default);
  // A story that shares its document with nothing gets a fresh one, unless this one still is.
  if (story.composed.parameters.isolate && previous) return fresh();
  document.title = `${entry.title} / ${story.input.name ?? entry.name}`;

  // The story before this one has to be over: its play function stopped, its hooks undone. One that
  // does not stop in time cannot be made to, so this story gets a document that never held it.
  if (
    previous &&
    !(await Promise.race([
      previous.ended.then(() => true),
      new Promise<false>((resolve) => setTimeout(resolve, STOP_MS, false)),
    ]))
  )
    return fresh();
  if (signal.aborted) return;

  run.running = story.run({
    canvas: root,
    state: run.state,
    name: entry.name,
    since: started,
    styled: styles(entry.css),
    onShow() {
      if (!failed(run)) {
        errorElement.hidden = true;
        root.hidden = false;
      }
      root.inert = false;
      shown = run;
    },
    onFail: showError,
  });
  await run.running.ended;
}

function start(state: PageState) {
  const previous = current;
  previous?.abort.abort();
  previous?.running?.stop();
  compileError = undefined;
  // The story that is leaving stays on the page until the next one is ready, and takes no more input.
  if (shown) root.inert = true;
  const run: Run = (current = { state, abort: new AbortController(), ended: Promise.resolve() });
  startRun(state);
  run.ended = execute(run, previous).catch((error) => {
    // What a run throws after it was told to stop is the stopping. Before the story is there, it is the page's to say.
    if (!run.abort.signal.aborted && !run.running) failLoading(run, error);
  });
}

/** The same story with other args or globals: it is shown again, and nothing else of the run happens again. */
function update(state: PageState) {
  const run = current!;
  run.state = state;
  setState(state);
  run.running?.update(state);
}

// The way down. The host navigates the page, and marks the navigation as its own (`navigate.ts`).
// Not intercepted, a navigation is the browser's: a fresh document.
window.navigation?.addEventListener('navigate', (event) => {
  // A page without a host made its own history with `showStory`: Back and Forward there are its own too.
  const own =
    isPageState(event.info) || (event.navigationType === 'traverse' && window.parent === window);
  if (!current || leaving || !event.canIntercept || !own) return;
  const next = taken(parseStoryPageUrl(base, event.destination.url));
  if (!next) return;
  const reload = event.navigationType === 'reload';
  const sameStory = next.storyId === current.state.storyId;
  // A run that left nothing on the page has nothing to show again: it gets another try with its next state.
  const again = reload || (failed(current) && !mounted(current));
  if (current.story?.composed.parameters.isolate && (!sameStory || again)) return;
  // Without these two, one change of an arg scrolls the story to the top and takes the focus out of its input.
  event.intercept({
    focusReset: 'manual',
    scroll: 'manual',
    async handler() {
      if (reload) start(current!.state);
      // Other code is another story under the same name: it runs from its start.
      else if (!sameStory || again || next.code !== current!.state.code) start(next);
      else if (storyPageUrl(base, next) !== storyPageUrl(base, current!.state)) update(next);
    },
  });
});

// A key the story did not use goes to the host, so its shortcuts work while the focus is in the story.
window.addEventListener('keydown', (event) => {
  // The element the key was pressed in, also inside a shadow root.
  const target = event.composedPath()[0];
  if (
    event.defaultPrevented ||
    (target instanceof HTMLElement &&
      (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)))
  )
    return;
  sendKey(event);
});

// From here on a failure is this script's to report (before it, `fail.ts` did). What nobody caught
// while a story runs is the run's own to report (`run.ts`). While a story's entry is on its way it
// is the page's: unless the story before is still on the page, as it may be that story's.
function uncaught(reason: unknown) {
  if (
    !current ||
    current.running ||
    done(current) ||
    (shown && shown !== current) ||
    (reason as { name?: string } | null)?.name === 'AbortError'
  )
    return;
  failLoading(current, reason);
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
    compileError = {
      message: [err.message, err.id && `in ${err.id}`, err.frame].filter(Boolean).join('\n\n'),
      stack: err.stack,
    };
  });
  // What failed may be fixed by what was just applied: a file that did not compile, a component that threw.
  import.meta.hot.on('vite:beforeUpdate', () => void updates++);
  import.meta.hot.on('vite:afterUpdate', () => current && failed(current) && start(current.state));
  import.meta.hot.on('vite:beforeFullReload', () => void (leaving = true));
}

const first = taken(parseStoryPageUrl(base, location.href));
if (first) start(first);
