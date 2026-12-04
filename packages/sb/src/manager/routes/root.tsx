import { useEffect } from 'react';
import { Outlet, useLoaderData, useLocation, useMatches, useParams } from 'react-router';

import type { Sidebar as SidebarData } from '../../shared/tree.ts';
import { Sidebar } from '../components/sidebar.tsx';
import { TooltipProvider } from '../components/ui/tooltip.tsx';
import { useManager } from '../context.tsx';
import { onKeyDown } from '../shortcuts.ts';

export default function Root() {
  const data = useLoaderData<SidebarData>();
  const params = useParams();
  const { panels } = useManager();
  const matches = useMatches();
  const { search } = useLocation();
  // Links to a story keep the panel that is open.
  const panel = panels.find((candidate) => matches.some((match) => match.id === candidate.id)) ?? panels[0];
  const full = new URLSearchParams(search).has('full');

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <TooltipProvider delay={400}>
      <div className="flex h-full">
        {!full && <Sidebar data={data} current={params.storyId ?? params.docsId} panel={panel?.path ?? ''} />}
        <main className={`bg-background flex min-w-0 flex-1 flex-col ${full ? '' : 'border-border border-l'}`}>
          <Outlet />
        </main>
      </div>
    </TooltipProvider>
  );
}
