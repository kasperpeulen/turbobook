import { BottomBarToggleIcon, MenuIcon } from '@storybook/icons';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import {
  Outlet,
  rootRouteId,
  Scripts,
  useLoaderData,
  useLocation,
  useMatch,
} from '@tanstack/react-router';
import { useEffect, type ReactNode } from 'react';

import {
  ancestors,
  countStatuses,
  filterRows,
  firstStoryOf,
  readFilter,
  shownOf,
  type Row,
  type Sidebar as SidebarData,
} from '../../shared/tree.ts';
import { MARK_SVG } from '../components/brand.tsx';
import { Resizer } from '../components/resizer.tsx';
import { Sidebar } from '../components/sidebar.tsx';
import { PLACED } from '../components/sidebar/tree.tsx';
import { Toolbar } from '../components/toolbar.tsx';
import { TooltipProvider } from '../components/ui/tooltip.tsx';
import { useManager, usePage } from '../context.tsx';
import {
  closeDrawer,
  movePanel,
  openDrawer,
  RESTORE,
  toggle,
  toggleFullScreen,
  WIDE,
} from '../layout.ts';
import { api, ask, found, projectTools, sidebarRows, statuses, story, tests } from '../read.ts';
import { useParams, type LoaderArgs } from '../router.tsx';
import { onKeyDown, useShortcuts } from '../shortcuts.ts';

/**
 * What every page shows: the sidebar and the toolbar. The toolbar's tools are in the manager's
 * entries, and the project's own are read from its preview file, so the server has all of them.
 *
 * The sidebar's rows and their statuses are the two answers a page does not carry whole: both grow
 * with the number of stories. A page from the server has the rows it shows (what its filter
 * leaves, and of that what is open) and the status each of those rows shows. The browser asks for
 * every row and every status, once: the page tells it to before its scripts run, and the two
 * lists replace what the page came with without a visible change.
 */
export async function loader({
  context: { queryClient },
  location,
}: LoaderArgs): Promise<SidebarData> {
  // The toolbar, and the test widget: the run someone asked for, and what the runs found.
  const rest = Promise.all([
    queryClient.fetchQuery(projectTools),
    queryClient.fetchQuery(tests),
    queryClient.fetchQuery(found),
  ]);
  // On a docs page the toolbar offers what its component's first story has: that story's answer.
  const [, kind, id] = location.pathname.split('/');
  const optionsOf = (rows: Row[]) => {
    const first = kind === 'docs' && id ? firstStoryOf(rows, decodeURIComponent(id)) : undefined;
    return first === undefined
      ? undefined
      : queryClient.fetchQuery(story(first)).then(
          () => undefined,
          () => undefined,
        );
  };
  // The browser has the two lists, or waits for them here: the sidebar is made from those.
  if (!import.meta.env.SSR)
    return Promise.all([
      queryClient.fetchQuery(sidebarRows).then(optionsOf),
      queryClient.fetchQuery(statuses),
      rest,
    ]).then(() => IN_THE_LISTS);
  // Asked without the cache: what is in the cache is in the page.
  const [rows, all] = await Promise.all([ask(api().sidebar), ask(api().statuses), rest]);
  await optionsOf(rows);
  // A page is named by the second part of its path: `/story/<id>/…`, `/docs/<id>`.
  return {
    ...shownOf(
      filterRows(rows, readFilter(location.search), all),
      all,
      location.pathname.split('/')[2],
    ),
    counts: countStatuses(rows, all),
    partial: true,
  };
}
/** What a navigation in the browser answers: nothing of its own. The same object every time, so nothing renders for it. */
const IN_THE_LISTS: SidebarData = { rows: [], statuses: {}, counts: {}, partial: false };

const FAVICON = `data:image/svg+xml,${encodeURIComponent(MARK_SVG)}`;
/** A story page in a frame can report before this page's own script runs. Nothing it says is lost (`reports.ts`). */
const EARLY = `__turbobookEarly=[];addEventListener('message',__turbobookEarly.hear=function(event){__turbobookEarly.push(event)})`;
const inline = (code: string) => ({ dangerouslySetInnerHTML: { __html: code } });

/**
 * The document: the root's shell, around whatever the root shows. Everything the first paint needs
 * is named in its head, so the browser asks for all of it at once.
 */
export function Document({ children }: { children: ReactNode }) {
  const page = usePage();
  const { entry, modules, styles, fonts } = page.assets;
  // Nothing, when the root had nothing to show.
  const partial = useMatch({
    from: rootRouteId,
    select: (match): boolean => match.loaderData?.partial === true,
  });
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
        {partial && (
          <link
            rel="preload"
            as="fetch"
            crossOrigin=""
            href={`${page.basename}/api/sidebar.json`}
          />
        )}
        {partial && (
          <link
            rel="preload"
            as="fetch"
            crossOrigin=""
            href={`${page.basename}/api/statuses.json`}
          />
        )}
        {modules.map((href) => (
          <link key={href} rel="modulepreload" href={href} />
        ))}
      </head>
      <body>
        {children}
        <script
          {...inline(`window.__turbobook=${JSON.stringify(page).replace(/</g, '\\u003c')}`)}
        />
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
  // Every row and every status, once each is there. They are also what hears that either changed.
  const { data: rows } = useQuery(sidebarRows);
  const { data: all } = useQuery(statuses);
  const { panels } = useManager();
  const params = useParams();
  const pathname = useLocation({ select: (location) => location.pathname });
  // Links to a story keep the panel that is open.
  const panel = panels.find((candidate) => candidate.name === pathname.split('/')[3]) ?? panels[0];
  const current: string | undefined = params.storyId ?? params.docsId;
  const known = rows ?? rendered.rows;
  const names = new Map(known.map((row) => [row[0], row[1]]));
  const trail =
    current && names.has(current)
      ? [...ancestors(known, current).reverse(), current].map((id) => names.get(id))
      : [];

  useShortcuts({
    fullScreen: toggleFullScreen,
    toggleNav: () => toggle('nav'),
    togglePanel: () => toggle('panel'),
    panelPosition: movePanel,
    toolbar: () => toggle('toolbar'),
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeDrawer();
      onKeyDown(event);
    };
    window.addEventListener('keydown', onKey);
    // A window that grows wide has no drawers any more, and nothing is behind one.
    const wide = window.matchMedia(WIDE);
    wide.addEventListener('change', closeDrawer);
    return () => {
      window.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', closeDrawer);
    };
  }, []);
  // A drawer belongs to the page it was opened on: the sidebar's has done its work once a page was
  // chosen, and the panel's is gone with its story. From tab to tab of the panel it stays open.
  useEffect(closeDrawer, [current ?? pathname]);

  return (
    <TooltipProvider delay={400}>
      <div className="turbobook-shell">
        <div className="turbobook-nav">
          <Sidebar
            rendered={rendered}
            rows={rows}
            statuses={all}
            current={current}
            panel={panel?.name}
          />
          <Resizer size="--nav-width" edge="right" min={240} label="Resize the sidebar" />
        </div>
        <main className="turbobook-main">
          <Toolbar
            storyId={params.storyId}
            optionsOf={params.docsId ? firstStoryOf(known, params.docsId) : undefined}
          />
          <div className="turbobook-page">
            <Outlet />
          </div>
        </main>
        <div className="turbobook-bar">
          <button
            type="button"
            className="flex h-full min-w-0 items-center gap-2.5 px-2.5"
            onClick={() => openDrawer('nav')}
            aria-label="Open navigation menu"
          >
            <MenuIcon />
            <span className="truncate">{trail.join('/')}</span>
          </button>
          {/* The stylesheet shows this one on a page that has a panel. */}
          <button
            type="button"
            className="turbobook-bar-panel h-full items-center px-2.5"
            onClick={() => openDrawer('panel')}
            aria-label="Open addon panel"
          >
            <BottomBarToggleIcon />
          </button>
        </div>
        {/* Behind an open drawer: it dims the page, and a tap on it closes the drawer. */}
        <div className="turbobook-backdrop" onClick={closeDrawer} />
      </div>
    </TooltipProvider>
  );
}
