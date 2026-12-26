import { inManager } from '../../../.turbobook/in-manager.tsx';
import preview from '../../../.turbobook/preview.tsx';
import { fn } from '../../preview/test.ts';
import { AddressView } from './address.tsx';

const meta = preview.meta({
  title: 'Shell/Address',
  component: AddressView,
  parameters: { layout: 'fullscreen', ...inManager({}) },
  args: { address: '/growers?country=nl', onGo: fn() },
  // Where it has too little room, it is laid out against the page.
  decorators: [
    (Story) => (
      <main className="turbobook-main min-h-32">
        <div className="turbobook-toolbar">{Story()}</div>
      </main>
    ),
  ],
});

/**
 * Where the app is that a story is a page of. What is typed is gone to with Enter: a path, with or
 * without its slash, or a URL pasted whole. A story of a component has no address, and no bar.
 */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent, expect }) => {
    const field = canvas.getByRole('textbox', { name: 'Address in the app' });
    expect(field).toHaveValue('/growers?country=nl');
    await userEvent.click(field);
    await userEvent.type(field, 'orchids{Enter}', {
      initialSelectionStart: 0,
      initialSelectionEnd: 99,
    });
    expect(args.onGo).toHaveBeenCalledWith('/orchids');
    expect(field).not.toHaveFocus();
  },
});

/** Escape puts back where the app is. */
export const Escaped = meta.story({
  play: async ({ args, canvas, userEvent, expect }) => {
    const field = canvas.getByRole('textbox', { name: 'Address in the app' });
    await userEvent.type(field, '/more{Escape}');
    expect(field).toHaveValue('/growers?country=nl');
    expect(args.onGo).not.toHaveBeenCalled();
  },
});

/** The address is being typed. */
export const Typing = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Address in the app' }), '&page=2');
  },
});
