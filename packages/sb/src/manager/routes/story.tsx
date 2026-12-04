import { BottomBarIcon, CloseIcon, SidebarAltIcon } from '@storybook/icons';
import { useState } from 'react';
import { NavLink, Outlet, useLoaderData, useLocation } from 'react-router';

import { reports, storyPageUrl } from '../../shared/contracts.ts';
import { Resizer } from '../components/resizer.tsx';
import { StoryFrame } from '../components/story-frame.tsx';
import { Tool } from '../components/tool.tsx';
import { CanvasToolbar, useCanvasSettings } from '../components/toolbar.tsx';
import { useManager } from '../context.tsx';
import { closeDrawer, movePanel, toggle } from '../layout.ts';
import { useReport } from '../reports.ts';
import { usePageState } from '../session.ts';
import type { StoryData } from './story.loader.ts';

export default function StoryRoute() {
  const { story } = useLoaderData<StoryData>();
  const { panels, basename } = useManager();
  const { search } = useLocation();
  const state = usePageState(story.id);
  const { bg, grid, viewport, zoom } = useCanvasSettings();
  const [reruns, setReruns] = useState(0);
  const render = useReport(reports.render, story.id);

  // Shown only when something went wrong: a toolbar that changes after every load would be a flicker of its own.
  const status = render?.phase === 'failed' && (
    <span className="text-destructive px-2 text-[12px] font-bold" data-testid="story-status" title={render.error?.message}>
      Story failed
    </span>
  );

  return (
    <div className="sb-story">
      <title>{`${story.title.split('/').at(-1)} - ${story.name} ⋅ Storybook`}</title>
      <CanvasToolbar storyHref={storyPageUrl(basename, state)} onRemount={() => setReruns((count) => count + 1)} status={status} />
      <div className="sb-canvas" data-bg={bg} data-grid={grid || undefined} data-zoom={zoom === 100 ? undefined : zoom} data-vp={viewport} data-testid="canvas">
        {/* One frame for every story: the next story is a navigation of the page inside it. */}
        <StoryFrame storyId={story.id} title={`${story.title} / ${story.name}`} reruns={reruns} />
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
