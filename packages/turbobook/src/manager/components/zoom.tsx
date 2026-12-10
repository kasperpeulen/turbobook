// Zoom, as Storybook's: the percentage in the toolbar, and behind it a field to type one, zoom in
// and out by steps, and three levels to jump to. Keys: ⌥ = and ⌥ - zoom in and out, ⌥ 0 goes back
// to 100%; on the button itself the arrows go by 1% (10% with shift). The value is the manager's
// global `zoom`, which the canvas reads; 100% is held nowhere, so a link at 100% says nothing of it.
import { Popover } from '@base-ui/react/popover';
import { UndoIcon, ZoomIcon } from '@storybook/icons';
import { useState, type KeyboardEvent, type ReactNode } from 'react';

import { cn } from '../lib/utils.ts';
import { useGlobal } from '../session.ts';
import { keyCaps, useShortcuts, type ShortcutId } from '../shortcuts.ts';
import { Button } from './ui/button.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip.tsx';

/** Storybook's steps. */
export const LEVELS = [0.25, 0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 2, 3, 4, 8];
const [MIN, MAX] = [LEVELS[0], LEVELS.at(-1)!];
const percent = (zoom: number) => `${Math.round(zoom * 100)}%`;

/** A zoom kept between the first and the last step, in whole percents. */
const clamp = (zoom: number) => Math.min(MAX, Math.max(MIN, Math.round(zoom * 100) / 100));

export function Zoom() {
  const [held, setGlobal] = useGlobal<number>('zoom');
  // A link can say anything: the button says a number between the first and the last step.
  const zoom = typeof held === 'number' && held > 0 ? clamp(held) : 1;
  const set = (next: number) => setGlobal(clamp(next) === 1 ? undefined : clamp(next));
  const zoomIn = () => set(LEVELS.find((level) => level > zoom) ?? MAX);
  const zoomOut = () => set(LEVELS.findLast((level) => level < zoom) ?? MIN);
  useShortcuts({ zoomIn, zoomOut, zoomReset: () => set(1) });

  // The button's own keys, as Storybook's has them.
  const onKeyDown = (event: KeyboardEvent) => {
    const by = event.shiftKey ? 0.1 : 0.01;
    const keys: Record<string, () => void> = {
      ArrowUp: () => set(zoom + by),
      ArrowDown: () => set(zoom - by),
      PageUp: zoomIn,
      PageDown: zoomOut,
      Home: () => set(MAX),
      End: () => set(MIN),
    };
    if (!keys[event.key]) return;
    event.preventDefault();
    keys[event.key]();
  };

  return (
    <Popover.Root>
      <Tooltip>
        <TooltipTrigger
          render={
            <Popover.Trigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Zoom: ${percent(zoom)}`}
                  aria-pressed={zoom !== 1}
                  onKeyDown={onKeyDown}
                  className={cn(
                    'w-auto min-w-12 px-2 text-[12px] font-bold tabular-nums',
                    zoom === 1 ? 'text-muted-foreground' : 'bg-accent text-primary',
                  )}
                />
              }
            />
          }
        >
          {percent(zoom)}
        </TooltipTrigger>
        <TooltipContent side="bottom">Change zoom level</TooltipContent>
      </Tooltip>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup
            aria-label="Zoom controls"
            className="bg-popover text-popover-foreground ring-foreground/10 w-56 rounded-lg p-1 text-sm shadow-md ring-1 outline-none"
          >
            {/* Typed and left with Enter or by leaving the field: a zoom between 25% and 800%. */}
            <Field key={zoom} zoom={zoom} onZoom={set} />
            <div className="bg-border -mx-1 my-1 h-px" />
            <Action onClick={zoomIn} disabled={zoom >= MAX} keys="zoomIn">
              Zoom in
            </Action>
            <Action onClick={zoomOut} disabled={zoom <= MIN} keys="zoomOut">
              Zoom out
            </Action>
            {[0.5, 1, 2].map((level) => (
              <Action
                key={level}
                onClick={() => set(level)}
                active={zoom === level}
                keys={level === 1 ? 'zoomReset' : undefined}
              >
                {percent(level)}
              </Action>
            ))}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** The field: the zoom in percent, and a button back to 100% while it is not. */
function Field({ zoom, onZoom }: { zoom: number; onZoom: (zoom: number) => void }) {
  const [typed, setTyped] = useState(String(Math.round(zoom * 100)));
  // What was typed, as the zoom it comes to: a number out of range says the step it is kept at.
  const commit = () => {
    const value = parseInt(typed, 10);
    const next = Number.isNaN(value) ? zoom : clamp(value / 100);
    setTyped(String(Math.round(next * 100)));
    onZoom(next);
  };
  return (
    <div className="flex h-8 items-center gap-1.5 px-1.5">
      <ZoomIcon className="text-muted-foreground size-3.5 shrink-0" />
      <label className="flex min-w-0 flex-1 items-center text-sm tabular-nums">
        <input
          aria-label="Zoom percentage"
          inputMode="numeric"
          className="w-0 min-w-0 flex-1 bg-transparent outline-none"
          value={typed}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setTyped(event.currentTarget.value.replace(/[^\d]/g, ''))}
          onBlur={commit}
          onKeyDown={(event) => event.key === 'Enter' && commit()}
        />
        <span className="text-muted-foreground" aria-hidden="true">
          %
        </span>
      </label>
      <button
        type="button"
        aria-label="Reset zoom"
        className={cn(
          'text-muted-foreground hover:text-foreground cursor-pointer [&_svg]:size-3.5',
          zoom === 1 && 'invisible',
        )}
        onClick={() => onZoom(1)}
      >
        <UndoIcon />
      </button>
    </div>
  );
}

function Action({
  children,
  onClick,
  disabled,
  active,
  keys,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  keys?: ShortcutId;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className="hover:bg-accent aria-pressed:text-primary flex h-7 w-full cursor-pointer items-center rounded-md px-1.5 text-left disabled:cursor-default disabled:opacity-50 aria-pressed:font-bold"
    >
      {children}
      {keys && (
        <kbd className="text-muted-foreground ml-auto font-sans text-xs tracking-widest">
          {keyCaps(keys)}
        </kbd>
      )}
    </button>
  );
}
