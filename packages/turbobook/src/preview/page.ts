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
  SHOWN_ONLY,
  storyEntryUrl,
  storyPageUrl,
  type ErrorInfo,
  type PageState,
  type StoryId,
} from '../shared/contracts.ts';
import { isPageState } from '../shared/navigate.ts';
import { base, report, sendKey, setState, startRun } from './channel.ts';
import type { Story } from './csf.ts';
import { describe, type Running } from './run.ts';
import { HOLD } from './style.ts';

/** `<story page>/entry.js`: the story, and the title and name the index gives it. */
type Entry = {
  default: Story;
  title: string;
  name: string;
  /** Its stylesheets are there. */
  styled?: Promise<unknown>;
};
/** The same in a static build: what the story needs (its scripts and its stylesheets), and what loads it. */
type BuiltEntry = Pick<Entry, 'title' | 'name'> & {
  files: string[];
  css?: string[];
  load: () => Promise<Story>;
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
/** How long the next story waits for the browser to have a picture of the page before it. */
const PICTURE_MS = 100;
/** How long the browser shows that picture. The document draws nothing meanwhile: a story that waits for a frame would wait for ever. */
const HOLD_MS = 500;
/** How long a story that starts over waits for another arg. */
const TYPING_MS = 250;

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

/** The files this document was told to fetch. */
const asked = new Set<string>();
/** What a story needs is on its way: every file of it at once. */
function preload({ files, css = [] }: BuiltEntry) {
  const add = (hrefs: string[], link: Partial<HTMLLinkElement>) =>
    hrefs
      .filter((href) => !asked.has(href) && asked.add(href))
      .forEach((href) =>
        document.head.append(Object.assign(document.createElement('link'), link, { href })),
      );
  add(files, { rel: 'modulepreload' });
  add(css, { rel: 'preload', as: 'style' });
}

async function loadBuilt(entry: BuiltEntry): Promise<Entry> {
  preload(entry);
  const styled = styles(entry.css);
  return { ...entry, styled, default: await entry.load() };
}

const entryUrl = (storyId: StoryId) =>
  storyEntryUrl(storyPageUrl(base, { storyId, args: {}, globals: {} }));

async function load(storyId: StoryId): Promise<Entry> {
  const url = entryUrl(storyId);
  const before = updates;
  try {
    // The browser remembers a module that failed. Another query makes it ask again.
    const found: Entry | BuiltEntry =
      updated.get(storyId) ??
      (await import(/* @vite-ignore */ broken.has(storyId) ? `${url}?t=${Date.now()}` : url));
    const entry: Entry = 'load' in found ? await loadBuilt(found) : found;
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

/**
 * The document is about to load again. A story that is a whole app is at an address of its own by
 * then, and what loads again is this page: so its address is put back first, past what the app's
 * router has put in place of `history`'s methods.
 */
function leave() {
  leaving = true;
  if (current)
    History.prototype.replaceState.call(history, null, '', storyPageUrl(base, current.state));
}
function fresh() {
  leave();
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
  // A whole app has put a `<body>` of its own in the place of the page's.
  if (!errorElement.isConnected) document.body.append(errorElement);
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

/** How much taller than its frame a story may be, and still be one the frame is as tall as. */
const SLACK = 40;
/**
 * A story that is shown to be read is in a frame as tall as it is (a docs page). With a few pixels
 * too few it would have a scrollbar for those, and keep the wheel, or the finger, from the page
 * around it. So then it does not scroll up and down. One that is really taller does.
 */
const still = document.head.appendChild(document.createElement('style'));
still.textContent = 'html{overflow-y:hidden!important}';
still.media = 'not all';
function fit() {
  // Not of a whole app, which has taken the root away: it is in a window (`APP_HEIGHT`), and scrolls.
  if (!(current && SHOWN_ONLY in current.state.globals && root.isConnected))
    return void (still.media = 'not all');
  // Measured without a scrollbar, which would make it narrower and so taller.
  still.media = 'all';
  if (document.documentElement.scrollHeight - window.innerHeight >= SLACK) still.media = 'not all';
}
// In the next frame: what is observed may not change in the same one.
new ResizeObserver(() => requestAnimationFrame(fit)).observe(document.documentElement);
window.addEventListener('resize', () => {
  fit();
  // Of another width, also when the root has the size it had, or is not there: a whole app.
  current?.running?.measure();
});

/**
 * A story that is a whole app takes its page away before the next one is there. The browser
 * keeps showing it until then, by a view transition that moves nothing. Resolves when the old page
 * may go, with what lets go of it.
 */
async function hold(): Promise<() => void> {
  const { promise: released, resolve: release } = Promise.withResolvers<void>();
  const captured = Promise.withResolvers<void>();
  const transition = document.startViewTransition?.({
    update: () => (captured.resolve(), released),
    types: [HOLD],
  });
  if (!transition) return release;
  // It is skipped when the page is out of sight, or when the app starts one of its own.
  for (const step of [transition.ready, transition.finished]) step.catch(() => {});
  // The next app is there with its own `<body>`, which is its server's HTML: before it runs.
  const observer = new MutationObserver(() => root.isConnected || release());
  observer.observe(document.documentElement, { childList: true });
  void released.then(() => (observer.disconnect(), clearTimeout(enough)));
  // A page that is not drawn is not captured either.
  const late = setTimeout(captured.resolve, PICTURE_MS);
  const enough = setTimeout(release, HOLD_MS);
  await captured.promise;
  clearTimeout(late);
  return release;
}

/** A story this page holds: its entry loaded, then its run. See the order in `contracts.ts`. */
async function execute(run: Run, previous: Run | undefined) {
  const { signal } = run.abort;
  const started = performance.now();
  report(reports.render, { phase: 'loading' });

  // A run that is told to stop while its story is still on its way has nothing to stop or undo: it ends there.
  const stopped = new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
  );
  stopped.catch(() => {});
  // Every key typed in a control would open another page of an app, and Safari allows a tab 100
  // changes of its address in 10 seconds. The last key counts.
  if (
    previous?.story?.startsOver &&
    previous.state.storyId === run.state.storyId &&
    JSON.stringify(previous.state.args) !== JSON.stringify(run.state.args)
  )
    await Promise.race([new Promise((resolve) => setTimeout(resolve, TYPING_MS)), stopped]);
  const loading = load(run.state.storyId);
  loading.catch(() => {});
  const entry = await Promise.race([loading, stopped]);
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
  const release = shown?.story?.startsOver ? await hold() : undefined;
  signal.addEventListener('abort', () => release?.(), { once: true });
  if (signal.aborted) return release?.();

  run.running = story.run({
    canvas: root,
    state: run.state,
    name: entry.name,
    since: started,
    styled: entry.styled,
    onShow() {
      if (!failed(run)) {
        errorElement.hidden = true;
        root.hidden = false;
      }
      root.inert = false;
      shown = run;
    },
    onRendered() {
      release?.();
      fit();
    },
    onFail: showError,
  });
  await run.running.ended;
  release?.();
}

function start(state: PageState) {
  const previous = current;
  previous?.abort.abort();
  previous?.running?.stop();
  compileError = undefined;
  // The story that is leaving stays on the page until the next one is ready, and takes no more input.
  if (shown) root.inert = true;
  const run: Run = (current = { state, abort: new AbortController(), ended: Promise.resolve() });
  // The same story: what it is, is known before it is loaded again.
  if (previous?.state.storyId === state.storyId) run.story = previous.story;
  startRun(state);
  fit();
  const executed = execute(run, previous).catch((error) => {
    // What a run throws after it was told to stop is the stopping. Before the story is there, it is the page's to say.
    if (!run.abort.signal.aborted && !run.running) failLoading(run, error);
  });
  // One that is told to stop while its story loads is over before the run it waits for is: the next one waits for both.
  run.ended = Promise.all([executed, previous?.ended]).then(() => {});
}

/** Whether the story on the page is another one with this state: see `startsOver`. */
function startsOver(next: PageState) {
  const { state, story } = current!;
  if (!story?.startsOver) return false;
  const made = ({ args, globals }: PageState) =>
    JSON.stringify([args, story.projectGlobals.map((name) => globals[name])]);
  return made(next) !== made(state);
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
  const reload = event.navigationType === 'reload';
  // A story that is a whole app is at an address of its own, and a reload is of that one.
  const next = reload && own ? current?.state : parseStoryPageUrl(base, event.destination.url);
  if (!next) return;
  // Another story, another state of this one, and this page loading again are not the story's to
  // follow, which can be an app with a router. What it does itself is, also when an app has a page
  // of its own at an address like this one's.
  if (
    leaving ||
    isPageState(event.info) ||
    (own && storyPageUrl(base, next) !== (current && storyPageUrl(base, current.state)))
  )
    event.stopImmediatePropagation();
  if (!current || leaving || !event.canIntercept || !own) return;
  const sameStory = next.storyId === current.state.storyId;
  // A run that left nothing on the page has nothing to show again: it gets another try with its next
  // state. And a story that was only shown has its test to run once it is opened.
  const again =
    reload ||
    (failed(current) && !mounted(current)) ||
    (SHOWN_ONLY in current.state.globals && !(SHOWN_ONLY in next.globals));
  if (current.story?.composed.parameters.isolate && (!sameStory || again)) {
    if (reload) {
      event.preventDefault();
      fresh();
    }
    return;
  }
  // Where a whole app is, for when it stays.
  const { href } = location;
  const { state } = history;
  // Without these two, one change of an arg scrolls the story to the top and takes the focus out of its input.
  event.intercept({
    focusReset: 'manual',
    scroll: 'manual',
    async handler() {
      if (reload) start(current!.state);
      else if (!sameStory || again || startsOver(next)) start(next);
      else {
        if (current!.story?.startsOver)
          History.prototype.replaceState.call(history, state, '', href);
        if (storyPageUrl(base, next) !== storyPageUrl(base, current!.state)) update(next);
      }
    },
  });
});

// Where a whole app is, after it went there. By then a navigation of the host is over too, and has
// put the app's address back.
window.navigation?.addEventListener('navigatesuccess', () => {
  if (!leaving) current?.running?.locate();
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
if (window.__turbobookPage) {
  window.__turbobookPage.started = true;
  // The host says which story may be next (the pointer is on its link). It is fetched and does not run.
  // Not in dev, where the entry is the story: importing it would run its file.
  if (!import.meta.hot)
    window.__turbobookPage.preload = (storyId) =>
      void import(/* @vite-ignore */ entryUrl(storyId)).then(preload, () => {});
}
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
  import.meta.hot.on('vite:beforeFullReload', leave);
}

const first = parseStoryPageUrl(base, location.href);
if (first) start(first);
