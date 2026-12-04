// The script of a story page. It names nothing but the story: args come from the page's own URL,
// and everything else comes from the story object.
import { emit } from './channel.ts';
import type { Story } from './react.tsx';

const readArgs = () => JSON.parse(new URLSearchParams(location.search).get('args') ?? '{}');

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
  const mounted = story.mount(root, readArgs(), onError);

  // The frame cannot size itself, so it tells its parent how tall the story is.
  new ResizeObserver(() => {
    const style = getComputedStyle(document.body);
    const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    emit({ type: 'height', height: Math.ceil(root.getBoundingClientRect().height + padding) });
  }).observe(root);

  // New args arrive as the page's next URL. The page moves to it without loading again.
  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.data?.sb !== 1 || event.data.type !== 'url') return;
    history.replaceState(null, '', event.data.url);
    mounted.update(readArgs());
  });

  // Painted: one frame after the render was committed.
  requestAnimationFrame(() =>
    setTimeout(async () => {
      emit({ type: 'rendered', ms: Math.round(performance.now()) });
      try {
        await story.play({ args: { ...story.composed.args, ...readArgs() }, parameters: story.composed.parameters, canvasElement: root });
      } catch (error) {
        onError(error as Error);
      }
    }, 0),
  );
}
