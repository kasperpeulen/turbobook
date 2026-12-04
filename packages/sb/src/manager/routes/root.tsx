import { BottomBarToggleIcon, MenuIcon } from '@storybook/icons';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { Outlet, rootRouteId, Scripts, useLoaderData, useLocation, useMatch } from '@tanstack/react-router';
import { useEffect, useMemo, type ReactNode } from 'react';

import { ancestors, filterRows, isOpenIn, leadingTo, readFilter, rowStatuses, visibleRows, type Sidebar as SidebarData } from '../../shared/tree.ts';
import { Resizer } from '../components/resizer.tsx';
import { Sidebar } from '../components/sidebar.tsx';
import { PLACED } from '../components/sidebar/tree.tsx';
import { Toolbar } from '../components/toolbar.tsx';
import { TooltipProvider } from '../components/ui/tooltip.tsx';
import { useManager, usePage } from '../context.tsx';
import { closeDrawer, movePanel, openDrawer, RESTORE, toggle, toggleFullScreen } from '../layout.ts';
import { api, ask, declared, sidebarRows, statuses } from '../read.ts';
import { useParams, type LoaderArgs } from '../router.tsx';
import { onKeyDown, useShortcuts } from '../shortcuts.ts';

/**
 * What every page shows: the sidebar, with the status of every story that has one, and the
 * toolbar, which is declared in Node.
 *
 * The sidebar's rows and their statuses are the two answers a page does not carry whole: both grow
 * with the number of stories. A page from the server has the rows it shows (what its filter
 * leaves, and of that what is open) and the status each of those rows shows. The browser asks for
 * every row and every status, once: the page tells it to before its scripts run, and the two
 * lists replace what the page came with without a visible change.
 */
export async function loader({ context: { queryClient }, location }: LoaderArgs): Promise<SidebarData> {
  const rest = queryClient.fetchQuery(declared);
  if (!import.meta.env.SSR) {
    const [rows, all] = await Promise.all([queryClient.fetchQuery(sidebarRows), queryClient.fetchQuery(statuses), rest]);
    return { rows, statuses: all, partial: false };
  }
  // Asked without the cache: what is in the cache is in the page.
  const [rows, all] = await Promise.all([ask(api().sidebar), ask(api().statuses), rest]);
  const filtered = filterRows(rows, readFilter(location.search), all);
  // A page is named by the second part of its path: `/story/<id>/…`, `/docs/<id>`.
  const shown = visibleRows(filtered, isOpenIn(leadingTo(filtered, location.pathname.split('/')[2])));
  const marks = rowStatuses(filtered, all);
  return { rows: shown, statuses: Object.fromEntries(shown.flatMap(([id]) => (marks[id] ? [[id, marks[id]]] : []))), partial: true };
}

const FAVICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="#FF4785"/><path fill="#fff" d="M13.6 9.6c0 .4 2.6.2 3-.1 0-2.6-1.4-4-4-4s-4.1 1.400-4.100 3.500c0 3.700 5 3.700 5 5.700 0 .6-.3.9-.9.9-.8 0-1.100-.4-1.100-1.800 0-.3-3-.4-3.100 0-.2 3.300 1.800 4.300 4.200 4.300 2.300 0 4.100-1.200 4.100-3.400 0-3.900-5-3.800-5-5.800 0-.8.600-.9.900-.9.400 0 1 .1 1 1.500z"/></svg>')}`;
/** A story page in a frame can report before this page's own script runs. Nothing it says is lost (`reports.ts`). */
const EARLY = `__sbEarly=[];addEventListener('message',__sbEarly.hear=function(event){__sbEarly.push(event)})`;
const inline = (code: string) => ({ dangerouslySetInnerHTML: { __html: code } });

/**
 * The document: the root's shell, around whatever the root shows. Everything the first paint needs
 * is named in its head, so the browser asks for all of it at once.
 */
export function Document({ children }: { children: ReactNode }) {
  const page = usePage();
  const { entry, modules, styles, fonts } = page.assets;
  // Nothing, when the root had nothing to show.
  const partial = useMatch({ from: rootRouteId, select: (match): boolean => match.loaderData?.partial === true });
  return (
    // The layout a browser remembers is put on this element before React is there, and React leaves it alone.
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        {/* Before the stylesheet, so the first paint already has the layout this browser remembers. */}
        <script {...inline(RESTORE)} />
        {/* No paint before the sidebar tree is there and is scrolled to its selected row: a page that
            arrives in pieces would show the tree at its top first. A browser that does not know this
            link paints as it likes. */}
        <link rel="expect" href={`#${PLACED}`} {...{ blocking: 'render' }} />
        <script {...inline(EARLY)} />
        <link rel="icon" href={FAVICON} />
        {/* With a precedence React puts it above the scripts it is told to preload, so it is asked for first. */}
        {styles.map((href) => (
          <link key={href} rel="stylesheet" href={href} precedence="default" />
        ))}
        {/* Preloaded, because a font that arrives after the first paint is not swapped in. */}
        {fonts.map((href) => (
          <link key={href} rel="preload" as="font" type="font/woff2" crossOrigin="" href={href} />
        ))}
        {/* Every row of the sidebar and every status are not in this page. They are fetched next to the scripts, not after them. */}
        {partial && <link rel="preload" as="fetch" crossOrigin="" href={`${page.basename}/api/sidebar.json`} />}
        {partial && <link rel="preload" as="fetch" crossOrigin="" href={`${page.basename}/api/statuses.json`} />}
        {modules.map((href) => (
          <link key={href} rel="modulepreload" href={href} />
        ))}
      </head>
      <body>
        {children}
        <script {...inline(`window.__sb=${JSON.stringify(page).replace(/</g, '\\u003c')}`)} />
        <script type="module" src={entry} />
        {/* The router's own: the answers this page was rendered from, for the browser to start with. */}
        <Scripts />
      </body>
    </html>
  );
}

/**
 * The shell: the sidebar next to the page, and the toolbar above it, on every page. On a narrow
 * screen the page has the screen to itself, with a bar under it that opens the sidebar and the
 * addon panel as drawers. Which of the two layouts it is, is for the stylesheet to say: the markup
 * is the same.
 */
export default function Root() {
  const rendered: SidebarData = useLoaderData({ from: rootRouteId });
  // Every row and every status, once both are there. They are also what hears that either changed.
  const { data: rows } = useQuery(sidebarRows);
  const { data: all } = useQuery(statuses);
  const data = useMemo(() => (rows && all ? { rows, statuses: all, partial: false } : rendered), [rows, all, rendered]);
  const { panels } = useManager();
  const params = useParams();
  const tools = useSuspenseQuery(declared).data;
  const pathname = useLocation({ select: (location) => location.pathname });
  // Links to a story keep the panel that is open.
  const panel = panels.find((candidate) => candidate.path === pathname.split('/')[3]) ?? panels[0];
  const current: string | undefined = params.storyId ?? params.docsId;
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
          <Sidebar data={data} current={current} panel={panel?.path} />
          <Resizer size="--nav-width" edge="right" min={240} label="Resize the sidebar" />
        </div>
        <main className="sb-main">
          <Toolbar declared={tools} storyId={params.storyId} />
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
