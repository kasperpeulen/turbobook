import { BottomBarToggleIcon, MenuIcon } from '@storybook/icons';
import { useEffect } from 'react';
import { Outlet, useLoaderData, useLocation, useMatches, useParams } from 'react-router';

import { ancestors } from '../../shared/tree.ts';
import { Resizer } from '../components/resizer.tsx';
import { Sidebar } from '../components/sidebar.tsx';
import { Toolbar } from '../components/toolbar.tsx';
import { TooltipProvider } from '../components/ui/tooltip.tsx';
import { useManager } from '../context.tsx';
import { closeDrawer, movePanel, openDrawer, toggle, toggleFullScreen } from '../layout.ts';
import { onKeyDown, useShortcuts } from '../shortcuts.ts';
import type { RootData } from './root.loader.ts';

/**
 * The shell: the sidebar next to the page, and the toolbar above it, on every page. On a narrow
 * screen the page has the screen to itself, with a bar under it that opens the sidebar and the
 * addon panel as drawers. Which of the two layouts it is, is for the stylesheet to say: the markup
 * is the same.
 */
export default function Root() {
  const data = useLoaderData<RootData>();
  const params = useParams();
  const { panels } = useManager();
  const matches = useMatches();
  const { pathname } = useLocation();
  // Links to a story keep the panel that is open.
  const panel = panels.find((candidate) => matches.some((match) => match.id === candidate.id)) ?? panels[0];
  const current = params.storyId ?? params.docsId;
  const names = new Map(data.rows.map((row) => [row[0], row[1]]));
  const trail = current && names.has(current) ? [...ancestors(data.rows, current).reverse(), current].map((id) => names.get(id)) : [];

  useShortcuts({ fullScreen: toggleFullScreen, toggleNav: () => toggle('nav'), togglePanel: () => toggle('panel'), panelPosition: movePanel, toolbar: () => toggle('toolbar') });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeDrawer();
      onKeyDown(event);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // A drawer belongs to the page it was opened on: the sidebar's has done its work once a page was
  // chosen, and the panel's is gone with its story. From tab to tab of the panel it stays open.
  useEffect(closeDrawer, [current ?? pathname]);

  return (
    <TooltipProvider delay={400}>
      <div className="sb-shell">
        <div className="sb-nav">
          <Sidebar data={data} current={current} panel={panel?.path ?? ''} />
          <Resizer size="--nav-width" edge="right" min={240} label="Resize the sidebar" />
        </div>
        <main className="sb-main">
          <Toolbar declared={data.declared} storyId={params.storyId} />
          <div className="sb-page">
            <Outlet />
          </div>
        </main>
        <div className="sb-bar">
          <button type="button" className="flex h-full min-w-0 items-center gap-2.5 px-2.5" onClick={() => openDrawer('nav')} aria-label="Open navigation menu">
            <MenuIcon />
            <span className="truncate">{trail.join('/')}</span>
          </button>
          {/* The stylesheet shows this one on a page that has a panel. */}
          <button type="button" className="sb-bar-panel h-full items-center px-2.5" onClick={() => openDrawer('panel')} aria-label="Open addon panel">
            <BottomBarToggleIcon />
          </button>
        </div>
        {/* Behind an open drawer: it dims the page, and a tap on it closes the drawer. */}
        <div className="sb-backdrop" onClick={closeDrawer} />
      </div>
    </TooltipProvider>
  );
}
