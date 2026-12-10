import { channel, definePreviewAddon } from 'turbobook/preview';

import './measure.css';

/** Storybook's colours: margin, border, padding, content. */
const LAYERS = ['margin', 'border', 'padding', 'content'] as const;
type Sides = { top: number; right: number; bottom: number; left: number };

/**
 * A layer of the page of its own, over the story and outside its root: four boxes, one inside the
 * other, and the labels. It takes no pointer, so the element under the pointer is the story's.
 */
let layer: HTMLElement | undefined;
function draw(element: Element | null) {
  layer ??= document.body.appendChild(
    Object.assign(document.createElement('div'), { className: 'turbobook-measure' }),
  );
  layer.replaceChildren();
  if (!element || !document.getElementById('turbobook-root')?.contains(element)) return;
  const style = getComputedStyle(element);
  const sides = (name: string): Sides => ({
    top: parseFloat(style.getPropertyValue(`${name}-top${name === 'border' ? '-width' : ''}`)),
    right: parseFloat(style.getPropertyValue(`${name}-right${name === 'border' ? '-width' : ''}`)),
    bottom: parseFloat(
      style.getPropertyValue(`${name}-bottom${name === 'border' ? '-width' : ''}`),
    ),
    left: parseFloat(style.getPropertyValue(`${name}-left${name === 'border' ? '-width' : ''}`)),
  });
  const margin = sides('margin');
  const border = sides('border');
  const padding = sides('padding');
  const box = element.getBoundingClientRect();
  // From the outside in: each box is the one before it, less the band of its layer.
  const around = (inner: DOMRect | Sides, band: Sides, grow: 1 | -1) => {
    const { top, left, right, bottom } = inner as Sides;
    return {
      top: top - grow * band.top,
      left: left - grow * band.left,
      right: right + grow * band.right,
      bottom: bottom + grow * band.bottom,
    };
  };
  const borderBox = { top: box.top, left: box.left, right: box.right, bottom: box.bottom };
  const boxes: Record<(typeof LAYERS)[number], Sides> = {
    margin: around(borderBox, margin, 1),
    border: borderBox,
    padding: around(borderBox, border, -1),
    content: around(around(borderBox, border, -1), padding, -1),
  };
  const bands: Record<(typeof LAYERS)[number], Sides | undefined> = {
    margin,
    border,
    padding,
    content: undefined,
  };
  for (const name of LAYERS) {
    const { top, left, right, bottom } = boxes[name];
    const band = bands[name];
    const part = layer.appendChild(document.createElement('div'));
    part.className = `turbobook-measure-${name}`;
    Object.assign(part.style, {
      top: `${top}px`,
      left: `${left}px`,
      width: `${Math.max(0, right - left)}px`,
      height: `${Math.max(0, bottom - top)}px`,
      borderWidth: band ? `${band.top}px ${band.right}px ${band.bottom}px ${band.left}px` : '0',
    });
    // What a band measures, in the middle of it at each side that has one, as Storybook labels them.
    if (band && name !== 'border')
      for (const side of ['top', 'right', 'bottom', 'left'] as const) {
        if (band[side] < 1) continue;
        const text = label(part, `${round(band[side])}`, '');
        Object.assign(text.style, {
          [side === 'top' || side === 'bottom' ? 'left' : 'top']: '50%',
          [side]: `${-band[side] / 2}px`,
          // The label's centre on the middle of the band: an edge is placed there, and moved by half.
          translate: { top: '-50% -50%', bottom: '-50% 50%', left: '-50% -50%', right: '50% -50%' }[
            side
          ],
        });
      }
  }
  // A border is thin: its labels stand outside the margin box, as in Storybook.
  const outside = layer.firstElementChild as HTMLElement;
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    if (border[side] < 1) continue;
    const text = label(outside, `${round(border[side])}`, 'turbobook-measure-border-label');
    Object.assign(text.style, {
      [side === 'top' || side === 'bottom' ? 'left' : 'top']: '50%',
      [side]: `${-margin[side] - 4}px`,
      translate: { top: '-50% -100%', bottom: '-50% 100%', left: '-100% -50%', right: '100% -50%' }[
        side
      ],
    });
  }
  // The size of the content, in the middle of it.
  const content = boxes.content;
  const size = label(
    layer.lastElementChild as HTMLElement,
    `${round(content.right - content.left)} x ${round(content.bottom - content.top)}`,
    'turbobook-measure-size',
  );
  Object.assign(size.style, { top: '50%', left: '50%', translate: '-50% -50%' });
}

const round = (value: number) => (Number.isInteger(value) ? value : Number(value.toFixed(2)));

function label(parent: HTMLElement, text: string, className: string) {
  const element = parent.appendChild(document.createElement('span'));
  element.className = `turbobook-measure-label ${className}`.trim();
  element.textContent = text;
  return element;
}

const move = (event: PointerEvent) => draw(document.elementFromPoint(event.clientX, event.clientY));
const leave = () => draw(null);

/** On, the page measures what the pointer is on; off, it measures nothing and draws nothing. */
function measure(on: unknown) {
  document.removeEventListener('pointermove', move);
  document.documentElement.removeEventListener('pointerleave', leave);
  draw(null);
  if (!on) return;
  document.addEventListener('pointermove', move);
  document.documentElement.addEventListener('pointerleave', leave);
}

// The global changes while a story is shown, without a new run: the page's state says so.
channel.onState(({ globals }) => measure(globals.measureEnabled));

/**
 * The preview entry: a preview file lists it, `addons: [measure()]`. It renders nothing, so it
 * needs no renderer: a hook starts or stops measuring as a story starts, and the channel when the
 * global changes.
 */
export default () =>
  definePreviewAddon({ beforeEach: ({ globals }) => void measure(globals.measureEnabled) });
