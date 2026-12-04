import { useState } from 'react';
import { NavLink, Outlet, useLoaderData, useLocation, useSearchParams } from 'react-router';

import { readArgs } from '../args.ts';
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

export default function StoryRoute() {
  const { story, preview } = useLoaderData<StoryData & { preview?: FrameState }>();
  const { panels, basename } = useManager();
  const { search } = useLocation();
  const [searchParams] = useSearchParams();
  const args = readArgs(searchParams);
  const { bg, grid, viewport, zoom, full } = useCanvasSettings();
  const [mounts, setMounts] = useState(0);

  const status = preview?.error ? (
    <span className="text-destructive px-2 text-[12px] font-bold" data-testid="story-status">
      Story failed to render
    </span>
  ) : preview?.renderedMs !== undefined ? (
    <span className="px-2 text-[12px]" data-testid="story-status">
      Rendered in {preview.renderedMs} ms
    </span>
  ) : null;

  return (
    <>
      <title>{`${story.title.split('/').at(-1)} - ${story.name} ⋅ Storybook`}</title>
      <Toolbar storyHref={storyUrl(basename, story.id, args)} onRemount={() => setMounts((count) => count + 1)} status={status} />
      <div className="sb-canvas" data-bg={bg} data-grid={grid || undefined} data-zoom={zoom === 100 ? undefined : zoom} data-vp={viewport} data-testid="canvas">
        <StoryFrame key={`${story.id}:${mounts}`} storyId={story.id} title={`${story.title} / ${story.name}`} args={args} />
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
