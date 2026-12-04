import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLoaderData, useLocation, useSearchParams } from 'react-router';

import { readArgs, type ArgOverrides } from '../args.ts';
import type { ClientLoaderArgs } from '../client.tsx';
import { StoryFrame, storyUrl } from '../components/story-frame.tsx';
import { Toolbar, useCanvasSettings } from '../components/toolbar.tsx';
import { useManager } from '../context.tsx';
import { previewState, type FrameState } from '../preview-store.ts';
import type { StoryData } from './story.loader.ts';

/** Adds what the story page has reported so far. It runs again after every message from that page. */
export async function clientLoader({ params, serverLoader }: ClientLoaderArgs) {
  return { ...(await serverLoader<StoryData>()), preview: previewState(params.storyId!) };
}

type Shown = { key: string; storyId: string; title: string; args: ArgOverrides };

/**
 * The canvas. A story is its own page, and a new page starts blank. So the next story loads in a
 * second frame behind the first, and the two change places once the new one has painted.
 */
function Canvas({ next }: { next: Shown }) {
  const [shown, setShown] = useState(next);
  const loading = shown.key !== next.key;
  useEffect(() => {
    if (!loading) return;
    // A story that never reports is shown anyway, with whatever it has.
    const timeout = setTimeout(() => setShown(next), 3000);
    return () => clearTimeout(timeout);
  }, [next.key, loading]);
  return (
    <>
      {/* While another story loads, the one on screen stays as it was. */}
      <StoryFrame key={shown.key} storyId={shown.storyId} title={shown.title} args={loading ? shown.args : next.args} />
      {loading && <StoryFrame key={next.key} storyId={next.storyId} title={next.title} args={next.args} onReady={() => setShown(next)} loading />}
    </>
  );
}

export default function StoryRoute() {
  const { story, preview } = useLoaderData<StoryData & { preview?: FrameState }>();
  const { panels, basename } = useManager();
  const { search } = useLocation();
  const [searchParams] = useSearchParams();
  const args = readArgs(searchParams);
  const { bg, grid, viewport, zoom, full } = useCanvasSettings();
  const [mounts, setMounts] = useState(0);

  // Shown only when something went wrong: a toolbar that changes after every load would be a flicker of its own.
  const status = preview?.error && (
    <span className="text-destructive px-2 text-[12px] font-bold" data-testid="story-status" title={preview.error}>
      Story failed to render
    </span>
  );

  return (
    <>
      <title>{`${story.title.split('/').at(-1)} - ${story.name} ⋅ Storybook`}</title>
      <Toolbar storyHref={storyUrl(basename, story.id, args)} onRemount={() => setMounts((count) => count + 1)} status={status} />
      <div className="sb-canvas" data-bg={bg} data-grid={grid || undefined} data-zoom={zoom === 100 ? undefined : zoom} data-vp={viewport} data-testid="canvas">
        <Canvas next={{ key: `${story.id}:${mounts}`, storyId: story.id, title: `${story.title} / ${story.name}`, args }} />
      </div>
      {!full && panels.length > 0 && (
        <section className="border-border flex h-[300px] shrink-0 flex-col border-t" aria-label="Addons" data-testid="panel">
          <nav className="border-border flex h-10 shrink-0 border-b" aria-label="Addon panels">
            {panels.map((panel) => (
              <NavLink key={panel.id} to={{ pathname: panel.path, search }} className="sb-tab" replace preventScrollReset>
                {panel.title}
              </NavLink>
            ))}
          </nav>
          <div className="min-h-0 flex-1 overflow-auto">
            <Outlet />
          </div>
        </section>
      )}
    </>
  );
}
