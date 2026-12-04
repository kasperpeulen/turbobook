import { BottomBarIcon, CloseIcon, ExpandIcon, GridIcon, GrowIcon, MenuIcon, PhotoIcon, ShareAltIcon, SidebarAltIcon, SyncIcon, ZoomIcon, ZoomOutIcon } from '@storybook/icons';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

import { toggle, toggleFullScreen } from '../layout.ts';
import { Tool } from './tool.tsx';
import { Button } from './ui/button.tsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/dropdown-menu.tsx';

/**
 * The strip above a page. Its own buttons change the layout, and a page puts its tools in between:
 * `children` at the left, `end` at the right.
 *
 * A layout button exists once for every state it can be in, and the stylesheet shows the one that
 * fits. So the markup does not depend on the layout, which only the browser knows.
 */
export function Toolbar({ children, end }: { children?: ReactNode; end?: ReactNode }) {
  return (
    // On a narrow screen the layout buttons are not there. A toolbar with nothing else in it is not either.
    <div className={children || end ? 'sb-toolbar' : 'sb-toolbar max-wide:hidden'} role="toolbar" aria-label="Toolbar" data-testid="toolbar">
      <Tool label="Show sidebar" className="nav-hidden:wide:inline-flex hidden">
        <button type="button" onClick={() => toggle('nav')}>
          <MenuIcon />
        </button>
      </Tool>
      {children && <span className="bg-border nav-hidden:wide:block mx-1 hidden h-5 w-px" />}
      {children}
      <div className="ml-auto flex items-center gap-1">
        {end}
        <Tool label="Enter full screen" className="wide:inline-flex full:wide:hidden hidden">
          <button type="button" onClick={toggleFullScreen}>
            <ExpandIcon />
          </button>
        </Tool>
        <Tool label="Exit full screen" className="full:wide:inline-flex hidden">
          <button type="button" onClick={toggleFullScreen}>
            <CloseIcon />
          </button>
        </Tool>
      </div>
    </div>
  );
}

/** Brings the addon panel back. For the toolbar of a page that has one. */
export const ShowPanel = () => (
  <Tool label="Show addon panel" className="panel-hidden:wide:inline-flex hidden">
    <button type="button" onClick={() => toggle('panel')}>
      <BottomBarIcon className="panel-right:hidden" />
      <SidebarAltIcon className="panel-right:block hidden" />
    </button>
  </Tool>
);

export const ZOOM_STEPS = [50, 75, 100, 125, 150, 200];

/** The canvas settings live in the URL, so every control here is a link and works without JavaScript. */
export function useCanvasSettings() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const withParam = (key: string, value: string | undefined) => {
    const next = new URLSearchParams(search);
    if (value === undefined) next.delete(key);
    else next.set(key, value);
    return { search: next.toString() };
  };
  return {
    bg: params.get('bg') ?? undefined,
    grid: params.has('grid'),
    viewport: params.get('vp') ?? undefined,
    zoom: Number(params.get('zoom') ?? 100),
    withParam,
  };
}

type Props = { storyHref: string; onRemount: () => void; status?: ReactNode };

/** The toolbar of a story: the tools that change the canvas. */
export function CanvasToolbar({ storyHref, onRemount, status }: Props) {
  const { bg, grid, viewport, zoom, withParam } = useCanvasSettings();
  const step = (direction: 1 | -1) => {
    const next = ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, ZOOM_STEPS.indexOf(zoom) + direction))] ?? 100;
    return withParam('zoom', next === 100 ? undefined : String(next));
  };
  const link = (to: { search: string }, children: ReactNode) => (
    <Link to={to} replace preventScrollReset>
      {children}
    </Link>
  );

  return (
    <Toolbar
      end={
        <>
          {status}
          {zoom !== 100 && <span className="px-1 text-[12px] font-bold">{zoom}%</span>}
          <Tool label="Open the story page in a new tab">
            <a href={storyHref} target="_blank" rel="noreferrer">
              <ShareAltIcon />
            </a>
          </Tool>
          <ShowPanel />
        </>
      }
    >
      <Tool label="Reload story">
        <button type="button" onClick={onRemount}>
          <SyncIcon />
        </button>
      </Tool>
      <Tool label="Zoom in">{link(step(1), <ZoomIcon />)}</Tool>
      <Tool label="Zoom out">{link(step(-1), <ZoomOutIcon />)}</Tool>
      <Tool label="Switch background" active={bg === 'dark'}>
        {link(withParam('bg', bg === 'dark' ? undefined : 'dark'), <PhotoIcon />)}
      </Tool>
      <Tool label="Show grid" active={grid}>
        {link(withParam('grid', grid ? undefined : '1'), <GridIcon />)}
      </Tool>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Change viewport" className={viewport ? 'bg-accent text-primary' : 'text-muted-foreground'} />}>
          <GrowIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {(
            [
              [undefined, 'Full width'],
              ['mobile', 'Mobile, 320 × 568'],
              ['tablet', 'Tablet, 834 × 1112'],
            ] as const
          ).map(([value, label]) => (
            <DropdownMenuItem key={label} render={<Link to={withParam('vp', value)} replace preventScrollReset />}>
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </Toolbar>
  );
}
