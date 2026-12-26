import { BottomBarToggleIcon, MenuIcon } from '@storybook/icons';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Outlet, Scripts, useLocation } from '@tanstack/react-router';
import { useEffect, type ReactNode } from 'react';

import { ancestors, firstStoryOf, type Row } from '../../shared/tree.ts';
import { MARK_SVG } from '../components/brand.tsx';
import { Canvas } from '../components/canvas.tsx';
import { Resizer } from '../components/resizer.tsx';
import { Sidebar } from '../components/sidebar.tsx';
import { PLACED } from '../components/sidebar/tree.tsx';
import { Toolbar } from '../components/toolbar.tsx';
import { TooltipProvider } from '../components/ui/tooltip.tsx';
import { usePage } from '../context.tsx';
import {
  closeDrawer,
  focusPart,
  movePanel,
  openDrawer,
  RESTORE,
  toggle,
  toggleFullScreen,
  WIDE,
} from '../layout.ts';
import {
  fetchedByTheBrowser,
  found,
  pathOf,
  projectTools,
  sidebarRows,
  statuses,
  story,
  tests,
} from '../read.ts';
import { useParams, type LoaderArgs } from '../router.tsx';
import { onKeyDown, useShortcuts } from '../shortcuts.ts';

/**
 * What every page shows: the sidebar and the toolbar. The toolbar's tools are in the manager's
 * entries, and the project's own are read from its preview file, so the server has all of them.
 *
 * The sidebar is drawn from two answers that a page of a static build does not carry
 * (`fetchedByTheBrowser`): every row, and every status. The server draws the page from them. The
 * browser fetches them next to its scripts, and the page comes to life from them, by the same
 * rules: so it is the same page.
 */
export async function loader({ context: { queryClient }, location }: LoaderArgs): Promise<void> {
  // On a docs page the toolbar offers what its component's first story has: that story's answer.
  const [, kind, id] = location.pathname.split('/');
  const optionsOf = (rows: Row[]) => {
    const first = kind === 'docs' && id ? firstStoryOf(rows, decodeURIComponent(id)) : undefined;
    return first === undefined
      ? undefined
      : queryClient.query(story(first)).then(
          () => undefined,
          () => undefined,
        );
  };
  await Promise.all([
    queryClient.query(sidebarRows).then(optionsOf),
    queryClient.query(statuses),
    // The toolbar, and the test widget: the run someone asked for, and what the runs found.
    queryClient.query(projectTools),
    queryClient.query(tests),
    queryClient.query(found),
  ]);
}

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
        {/* What the page does not carry, asked for next to the scripts and not after them. */}
        {fetchedByTheBrowser(page).map(({ queryKey }) => (
          <link
            key={pathOf(queryKey)}
            rel="preload"
            as="fetch"
            crossOrigin=""
            href={`${page.basename}/api/${pathOf(queryKey)}.json`}
          />
        ))}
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
  // Every row and every status: the page was drawn from them. A page of a static build comes to
  // life once the browser has fetched them (`fetchedByTheBrowser`); a page of a dev server carries
  // them. They are also what hears that either changed.
  const { data: rows } = useSuspenseQuery(sidebarRows);
  const { data: all } = useSuspenseQuery(statuses);
  const params = useParams();
  const pathname = useLocation({ select: (location) => location.pathname });
  const current: string | undefined = params.storyId ?? params.docsId;
  const names = new Map(rows.map((row) => [row[0], row[1]]));
  const trail =
    current && names.has(current)
      ? [...ancestors(rows, current).reverse(), current].map((id) => names.get(id))
      : [];

  useShortcuts({
    fullScreen: toggleFullScreen,
    toggleNav: () => toggle('nav'),
    togglePanel: () => toggle('panel'),
    panelPosition: movePanel,
    toolbar: () => toggle('toolbar'),
    focusNav: () => focusPart('nav'),
    focusCanvas: () => focusPart('canvas'),
    focusPanel: () => focusPart('panel'),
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
          <Sidebar rows={rows} statuses={all} current={current} />
          <Resizer size="--nav-width" edge="right" min={240} label="Resize the sidebar" />
        </div>
        <main className="turbobook-main" id="turbobook-main" tabIndex={-1}>
          <Toolbar
            storyId={params.storyId}
            optionsOf={params.docsId ? firstStoryOf(rows, params.docsId) : undefined}
          />
          <Canvas
            first={
              (params.docsId && firstStoryOf(rows, params.docsId)) ||
              rows.find(([, , type]) => type === 's')?.[0]
            }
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
