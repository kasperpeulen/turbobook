import { SHOWN } from '../../../.turbobook/fixtures.ts';
import { at, inManager, NOT_IN_FRAMES } from '../../../.turbobook/in-manager.tsx';
import preview from '../../../.turbobook/preview.tsx';
import { StoryFrame } from './story-frame.tsx';

/** What the frame shows, once its story page has rendered: the page is a real one, of this Turbobook. */
const shown = (frame: HTMLElement) =>
  (frame as HTMLIFrameElement).contentDocument?.querySelector('#turbobook-root button');

const meta = preview.meta({
  title: 'Shell/Story Frame',
  component: StoryFrame,
  parameters: NOT_IN_FRAMES,
  args: { storyId: SHOWN, title: 'Shadcn/Button / Variants' },
});

/** Without a height the frame fills what it is in: the canvas. Its URL is the story page's, which is its whole input. */
export const InACanvas = meta.story({
  decorators: [
    (Story) => <div className="turbobook-canvas border-border h-48 border">{Story()}</div>,
  ],
  play: async ({ canvas, expect, waitFor }) => {
    const frame = canvas.getByTitle('Shadcn/Button / Variants');
    expect(frame).toHaveAttribute('src', expect.stringMatching(new RegExp(`/preview/${SHOWN}/$`)));
    await waitFor(() => expect(shown(frame)).toBeTruthy(), { timeout: 10_000 });
  },
});

/** The globals of the session are in the frame's URL: the story page reads them from there. */
export const WithGlobals = meta.story({
  parameters: {
    ...NOT_IN_FRAMES,
    ...inManager({ url: at('/', { globals: { theme: 'dark', backgrounds: { grid: true } } }) }),
  },
  decorators: [
    (Story) => <div className="turbobook-canvas border-border h-48 border">{Story()}</div>,
  ],
  play: async ({ canvas, expect, waitFor }) => {
    const frame = canvas.getByTitle('Shadcn/Button / Variants') as HTMLIFrameElement;
    await waitFor(() => expect(frame.contentDocument?.documentElement.dataset.theme).toBe('dark'), {
      timeout: 10_000,
    });
  },
});

/** On a docs page a frame is as tall as its story, when the server knows how tall that is. */
export const AsTallAsItsStory = meta.story({
  args: { height: 104, className: 'border-border block w-full border' },
  play: ({ canvas, expect }) => {
    expect(canvas.getByTitle('Shadcn/Button / Variants')).toHaveAttribute('height', '104');
  },
});

/** A story no browser has measured yet gets a default height. */
export const HeightNotKnown = meta.story({
  args: { height: 'unknown', className: 'border-border block w-full border' },
});
