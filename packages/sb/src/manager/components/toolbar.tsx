import { ExternalLink, Grid3x3, Image, Maximize, Minimize, RefreshCw, Smartphone, ZoomIn, ZoomOut } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

import { Button } from './ui/button.tsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/dropdown-menu.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip.tsx';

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
    full: params.has('full'),
    withParam,
  };
}

function Tool({ label, children, active }: { label: string; children: ReactElement; active?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button variant="ghost" size="icon-sm" nativeButton={children.type === 'button'} aria-label={label} aria-pressed={active} className={active ? 'bg-accent text-primary' : 'text-muted-foreground'} render={children} />}
      />
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

type Props = { storyHref: string; onRemount: () => void; status?: ReactNode };

export function Toolbar({ storyHref, onRemount, status }: Props) {
  const { bg, grid, viewport, zoom, full, withParam } = useCanvasSettings();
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
    <div className="border-border text-muted-foreground flex h-10 shrink-0 items-center gap-1 border-b px-2.5" role="toolbar" aria-label="Canvas" data-testid="toolbar">
      <Tool label="Reload story">
        <button type="button" onClick={onRemount}>
          <RefreshCw />
        </button>
      </Tool>
      <Tool label="Zoom in">{link(step(1), <ZoomIn />)}</Tool>
      <Tool label="Zoom out">{link(step(-1), <ZoomOut />)}</Tool>
      <Tool label="Switch background" active={bg === 'dark'}>
        {link(withParam('bg', bg === 'dark' ? undefined : 'dark'), <Image />)}
      </Tool>
      <Tool label="Show grid" active={grid}>
        {link(withParam('grid', grid ? undefined : '1'), <Grid3x3 />)}
      </Tool>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Change viewport" className={viewport ? 'bg-accent text-primary' : 'text-muted-foreground'} />}>
          <Smartphone />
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
      <div className="ml-auto flex items-center gap-1">
        {status}
        {zoom !== 100 && <span className="px-1 text-[12px] font-bold">{zoom}%</span>}
        <Tool label="Open the story page in a new tab">
          <a href={storyHref} target="_blank" rel="noreferrer">
            <ExternalLink />
          </a>
        </Tool>
        <Tool label={full ? 'Leave full screen' : 'Full screen'} active={full}>
          {link(withParam('full', full ? undefined : '1'), full ? <Minimize /> : <Maximize />)}
        </Tool>
      </div>
    </div>
  );
}
