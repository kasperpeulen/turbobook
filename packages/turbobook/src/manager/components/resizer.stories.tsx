import { isWide } from '../../../.turbobook/in-manager.tsx';
import preview from '../../../.turbobook/preview.tsx';
import { Resizer } from './resizer.tsx';

const meta = preview.meta({
  title: 'Shell/Resizer',
  component: Resizer,
  // The handle sits on an edge of the part it resizes, and writes that part's size on the root element.
  args: { size: '--nav-width', edge: 'right', min: 240, label: 'Resize the sidebar' },
  render: (args) => (
    <div
      className="bg-sidebar border-border relative border"
      style={
        args.edge === 'top'
          ? { height: `var(${args.size})`, width: 320 }
          : { width: `var(${args.size})`, height: 160 }
      }
    >
      <p className="text-muted-foreground p-3 text-[12px]">
        Drag the edge, or focus it and use the arrow keys.
      </p>
      <Resizer {...args} />
    </div>
  ),
});

/** The sidebar's handle, on its right edge. The arrow keys move it by ten pixels, and never under its minimum. */
export const OnTheRight = meta.story({
  play: async ({ canvas, userEvent, expect }) => {
    // On a narrow screen nothing is resized: there is no handle.
    if (!isWide()) return expect(canvas.queryByRole('separator')).toBeNull();
    const handle = canvas.getByRole('separator', { name: 'Resize the sidebar' });
    const width = () => document.documentElement.style.getPropertyValue('--nav-width');
    handle.focus();
    expect(handle).toHaveAttribute('aria-valuenow', '300');
    await userEvent.keyboard('{ArrowRight}{ArrowRight}');
    expect(width()).toBe('320px');
    expect(handle).toHaveAttribute('aria-valuenow', '320');
    // What a drag changes is remembered.
    expect(JSON.parse(localStorage.getItem('turbobook:layout')!)).toEqual({
      '--nav-width': '320px',
    });
    for (let press = 0; press < 12; press++) await userEvent.keyboard('{ArrowLeft}');
    expect(width()).toBe('240px');
  },
});

/** The addon panel under the canvas: its handle is on its top edge. */
export const OnTheTop = meta.story({
  args: { size: '--panel-height', edge: 'top', min: 100, label: 'Resize the addon panel' },
  decorators: [(Story) => <div className="pt-6">{Story()}</div>],
  play: async ({ canvas, userEvent, expect }) => {
    if (!isWide()) return expect(canvas.queryByRole('separator')).toBeNull();
    canvas.getByRole('separator').focus();
    await userEvent.keyboard('{ArrowUp}');
    expect(document.documentElement.style.getPropertyValue('--panel-height')).toBe('310px');
  },
});

/** The addon panel at the right of the canvas: its handle is on its left edge. */
export const OnTheLeft = meta.story({
  args: { size: '--panel-width', edge: 'left', min: 270, label: 'Resize the addon panel' },
  decorators: [(Story) => <div className="pl-6">{Story()}</div>],
});
