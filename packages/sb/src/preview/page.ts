// The script of a story page. It names nothing but the story: args and globals come from the
// page's own URL, and everything else comes from the story object.
//
// It speaks twice for now. The messages of `emit` are what the manager's frame listens to today.
// The reports (`report`) are the contracts' (sections 3 and 4): the server's collector hears those,
// and the manager will once the story page is rebuilt on them (SB-2646), which replaces this file.
import { encodeValue, parseStoryPageUrl, reports, type Json, type Prepared, type ProjectFacts, type RenderFact, type Run } from '../shared/contracts.ts';
import { emit, report } from './channel.ts';
import type { Story } from './react.tsx';

/** What this page's URL says: `<base>/preview/<story id>/?args=…&globals=…`. */
const read = () => parseStoryPageUrl(location.pathname.slice(0, location.pathname.lastIndexOf('/preview/')), location.href)!;
const encodeRecord = (value: unknown) => encodeValue(value ?? {}) as Record<string, Json>;

export function show(stories: Record<string, unknown>) {
  const exportName = document.documentElement.dataset.story!;
  const story = stories[exportName] as Story | undefined;
  const root = document.getElementById('storybook-root')!;
  // Not `crypto.randomUUID`: a story page is also opened over plain http, where that does not exist.
  const doc = Math.random().toString(36).slice(2);
  /** Which run a report belongs to, with the URL the page has when it is sent. */
  const run = (): Run => ({ doc, run: 1, storyId: read().storyId, url: location.pathname + location.search });
  // A run that failed stays failed, whatever it reports after.
  let failed = false;
  const render = (fact: RenderFact) => {
    if (failed) return;
    failed = fact.phase === 'failed';
    report(run(), reports.render, fact as Json);
  };
  const onError = (error: Error) => {
    emit({ type: 'error', message: String(error.stack ?? error) });
    render({ phase: 'failed', status: 'error', error: { message: String(error.message ?? error), stack: error.stack } });
  };

  render({ phase: 'loading' });
  if (!story?.mount) {
    root.textContent = `No story "${exportName}" in this file.`;
    return onError(new Error(root.textContent));
  }

  const { composed, project } = story;
  report(run(), reports.prepared, {
    name: story.input.name ?? exportName,
    args: encodeRecord(composed.args),
    argTypes: encodeRecord(composed.argTypes) as Prepared['argTypes'],
    parameters: encodeRecord(composed.parameters),
    tags: composed.tags,
    globals: {},
    hasPlay: composed.hasPlay,
  } satisfies Prepared);
  report(run(), reports.project, {
    globalTypes: encodeRecord(project.globalTypes) as ProjectFacts['globalTypes'],
    initialGlobals: encodeRecord(project.initialGlobals),
    parameters: encodeRecord(project.parameters),
  } satisfies ProjectFacts);

  document.body.classList.add(`sb-${composed.parameters.layout ?? 'padded'}`);
  const mounted = story.mount(root, read(), onError);

  // A frame cannot size itself to its content. The page says how tall the story is: once now that
  // it is mounted, so the height is known before the story counts as rendered, and after every change.
  let reported = 0;
  const measure = () => {
    // Nothing to report while the story is not there.
    const content = root.getBoundingClientRect().height;
    if (content === 0) return;
    const style = getComputedStyle(document.body);
    const height = Math.ceil(content + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom));
    if (height === reported) return;
    reported = height;
    emit({ type: 'height', height });
    report(run(), reports.height, { height, width: window.innerWidth });
  };
  measure();
  new ResizeObserver(measure).observe(root);

  // New args and globals arrive as the page's next URL. The page moves to it without loading again.
  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.data?.sb !== 1 || event.data.type !== 'url') return;
    history.replaceState(null, '', event.data.url);
    mounted.update(read());
  });

  // A key the story did not use goes to the manager, so its shortcuts work while focus is in the story.
  window.addEventListener('keydown', (event) => {
    const { target } = event;
    if (event.defaultPrevented || (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)))) return;
    const { key, code, altKey, ctrlKey, metaKey, shiftKey } = event;
    emit({ type: 'key', key, code, altKey, ctrlKey, metaKey, shiftKey });
  });

  // Painted: one frame after the render was committed.
  requestAnimationFrame(() =>
    setTimeout(async () => {
      emit({ type: 'rendered', ms: Math.round(performance.now()) });
      render({ phase: 'rendered', ms: Math.round(performance.now()) });
      try {
        const input = read();
        await story.play({ args: story.args(input), globals: input.globals, parameters: composed.parameters, canvasElement: root });
        // What play did to the height is said before the run is said to be over.
        measure();
        render({ phase: 'played', ms: Math.round(performance.now()) });
      } catch (error) {
        onError(error as Error);
      }
    }, 0),
  );
}
