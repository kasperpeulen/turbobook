import { BottomBarIcon, CloseIcon, SidebarAltIcon } from '@storybook/icons';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLoaderData, useLocation, useSearchParams } from 'react-router';

import { readArgs, type ArgOverrides } from '../args.ts';
import type { ClientLoaderArgs } from '../client.tsx';
import { Resizer } from '../components/resizer.tsx';
import { StoryFrame, storyUrl } from '../components/story-frame.tsx';
import { Tool } from '../components/tool.tsx';
import { CanvasToolbar, useCanvasSettings } from '../components/toolbar.tsx';
import { useManager } from '../context.tsx';
import { closeDrawer, movePanel, toggle } from '../layout.ts';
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
  const { bg, grid, viewport, zoom } = useCanvasSettings();
  const [mounts, setMounts] = useState(0);

  // Shown only when something went wrong: a toolbar that changes after every load would be a flicker of its own.
  const status = preview?.error && (
    <span className="text-destructive px-2 text-[12px] font-bold" data-testid="story-status" title={preview.error}>
      Story failed to render
    </span>
  );

  return (
    <div className="sb-story">
      <title>{`${story.title.split('/').at(-1)} - ${story.name} ⋅ Storybook`}</title>
      <CanvasToolbar storyHref={storyUrl(basename, story.id, args)} onRemount={() => setMounts((count) => count + 1)} status={status} />
      <div className="sb-canvas" data-bg={bg} data-grid={grid || undefined} data-zoom={zoom === 100 ? undefined : zoom} data-vp={viewport} data-testid="canvas">
        <Canvas next={{ key: `${story.id}:${mounts}`, storyId: story.id, title: `${story.title} / ${story.name}`, args }} />
      </div>
      {panels.length > 0 && (
        <section className="sb-panel" aria-label="Addons" data-testid="panel">
          <Resizer size="--panel-height" edge="top" min={100} label="Resize the addon panel" />
          <Resizer size="--panel-width" edge="left" min={270} label="Resize the addon panel" />
          <div className="border-border flex h-10 shrink-0 border-b">
            <nav className="flex min-w-0 flex-1 overflow-x-auto" aria-label="Addon panels">
              {panels.map((panel) => (
                <NavLink key={panel.id} to={{ pathname: panel.path, search }} className="sb-tab" replace preventScrollReset>
                  {panel.title}
                </NavLink>
              ))}
            </nav>
            <div className="flex items-center gap-1 px-2">
              <Tool label="Move addon panel to the right" className="max-wide:hidden panel-right:hidden">
                <button type="button" onClick={movePanel}>
                  <SidebarAltIcon />
                </button>
              </Tool>
              <Tool label="Move addon panel to the bottom" className="panel-right:wide:inline-flex hidden">
                <button type="button" onClick={movePanel}>
                  <BottomBarIcon />
                </button>
              </Tool>
              {/* As part of the page, hiding the panel is a choice to remember. Closing its drawer is not. */}
              <Tool label="Hide addon panel" className="max-wide:hidden">
                <button type="button" onClick={() => toggle('panel')}>
                  <CloseIcon />
                </button>
              </Tool>
              <Tool label="Close addon panel" className="wide:hidden">
                <button type="button" onClick={closeDrawer}>
                  <CloseIcon />
                </button>
              </Tool>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            <Outlet />
          </div>
        </section>
      )}
    </div>
  );
}
