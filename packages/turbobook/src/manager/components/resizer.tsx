import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';

import { apply, set, type Size } from '../layout.ts';

type Edge = 'left' | 'right' | 'top';
type Props = {
  /** The CSS variable this handle sets. */
  size: Size;
  /** The edge of its parent the handle sits on. The parent grows and shrinks on that side. */
  edge: Edge;
  min: number;
  label: string;
};

/** The arrow keys that shrink and grow the parent, per edge. */
const KEYS: Record<Edge, [shrink: string, grow: string]> = {
  left: ['ArrowRight', 'ArrowLeft'],
  right: ['ArrowLeft', 'ArrowRight'],
  top: ['ArrowDown', 'ArrowUp'],
};

/** The size of the part a handle resizes. The stylesheet keeps a part inside the window, so what is remembered is what was on screen. */
const extentOf = (handle: HTMLElement, edge: Edge) =>
  Math.round(handle.parentElement!.getBoundingClientRect()[edge === 'top' ? 'height' : 'width']);

/**
 * A handle on the edge of a part of the shell. Dragging it writes a CSS variable on the root
 * element, which the stylesheet reads: React does not render while the part changes size.
 */
export function Resizer({ size, edge, min, label }: Props) {
  // Where a drag began: the pointer along the handle's axis, and the size of the part.
  const start = useRef({ pointer: 0, extent: 0 });
  const along = (event: PointerEvent) => (edge === 'top' ? event.clientY : event.clientX);
  const extent = (handle: HTMLElement) => extentOf(handle, edge);
  const remember = (handle: HTMLElement, wanted = extent(handle)) => {
    set(size, `${Math.max(min, wanted)}px`);
    handle.setAttribute('aria-valuenow', String(extent(handle)));
  };

  // A handle that can be focused says how large its part is. Only the browser knows: the size is
  // the stylesheet's, so the server's HTML has none, and it is said once the page has come to life.
  const handle = useRef<HTMLDivElement>(null);
  useEffect(
    () => handle.current!.setAttribute('aria-valuenow', String(extentOf(handle.current!, edge))),
    [edge],
  );

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const moved = (along(event) - start.current.pointer) * (edge === 'right' ? 1 : -1);
    apply(size, `${Math.max(min, Math.round(start.current.extent + moved))}px`);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const direction = KEYS[edge].indexOf(event.key);
    if (direction < 0) return;
    event.preventDefault();
    remember(event.currentTarget, extent(event.currentTarget) + (direction ? 10 : -10));
  };

  return (
    <div
      ref={handle}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={edge === 'top' ? 'horizontal' : 'vertical'}
      aria-valuemin={min}
      className="turbobook-resizer"
      data-edge={edge}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        // No text gets selected on the way. The capture keeps the pointer and its cursor, also over the story's frame.
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { pointer: along(event), extent: extent(event.currentTarget) };
      }}
      onPointerMove={onPointerMove}
      onLostPointerCapture={(event) => {
        // A click on the handle is not a drag: nothing changed, so nothing is remembered.
        if (extent(event.currentTarget) !== start.current.extent) remember(event.currentTarget);
      }}
      onFocus={(event) =>
        event.currentTarget.setAttribute('aria-valuenow', String(extent(event.currentTarget)))
      }
      onKeyDown={onKeyDown}
    />
  );
}
