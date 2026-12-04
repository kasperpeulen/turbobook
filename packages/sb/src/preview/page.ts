// The script of a story page. It names nothing but the story: args and globals come from the
// page's own URL, and everything else comes from the story object.
import { parseStoryPageUrl } from '../shared/contracts.ts';
import { emit } from './channel.ts';
import type { Story } from './react.tsx';

/** What this page's URL says: `<base>/preview/<story id>/?args=…&globals=…`. */
const read = () => parseStoryPageUrl(location.pathname.slice(0, location.pathname.lastIndexOf('/preview/')), location.href)!;

export function show(stories: Record<string, unknown>) {
  const exportName = document.documentElement.dataset.story!;
  const story = stories[exportName] as Story | undefined;
  const root = document.getElementById('storybook-root')!;
  if (!story?.mount) {
    root.textContent = `No story "${exportName}" in this file.`;
    emit({ type: 'error', message: root.textContent });
    return;
  }

  document.body.classList.add(`sb-${story.composed.parameters.layout ?? 'padded'}`);
  const onError = (error: Error) => emit({ type: 'error', message: String(error.stack ?? error) });
  const mounted = story.mount(root, read(), onError);

  // A frame cannot size itself to its content. The page says how tall the story is: to its parent,
  // and on its root element, where a build can read it.
  new ResizeObserver(() => {
    // Nothing to report until the story is there.
    const content = root.getBoundingClientRect().height;
    if (content === 0) return;
    const style = getComputedStyle(document.body);
    const height = Math.ceil(content + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom));
    document.documentElement.dataset.height = String(height);
    emit({ type: 'height', height });
  }).observe(root);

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
      try {
        const input = read();
        await story.play({ args: story.args(input), globals: input.globals, parameters: story.composed.parameters, canvasElement: root });
      } catch (error) {
        onError(error as Error);
      }
    }, 0),
  );
}
