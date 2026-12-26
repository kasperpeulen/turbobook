import { PROJECT_TOOLS, PANELS, SHOWN, story } from '../../../.turbobook/fixtures.ts';
import {
  at,
  inManager,
  isWide,
  NOT_IN_FRAMES,
  type Manager,
} from '../../../.turbobook/in-manager.tsx';
import preview from '../../../.turbobook/preview.tsx';
import { ActionsBadge } from '../../addons/actions/panel.tsx';
import { actionCalls } from '../../shared/actions.ts';
import { Canvas } from '../components/canvas.tsx';
import StoryRoute from './story.tsx';

const url = `/story/${SHOWN}`;
/** A story's page at `url`: the story is a real one of this Turbobook, so its frame has a page to show. */
const page = (more: Manager = {}) => ({
  ...NOT_IN_FRAMES,
  ...inManager({
    path: 'story/$storyId',
    url,
    panels: PANELS,
    ...more,
    answers: {
      tools: PROJECT_TOOLS,
      [`story/${SHOWN}`]: story(SHOWN, { title: 'Shadcn/Button', name: 'Variants' }),
      ...more.answers,
    },
  }),
});

const meta = preview.meta({
  title: 'Shell/Story Page',
  component: StoryRoute,
  parameters: { layout: 'fullscreen', ...page() },
  // With the canvas, which the shell has: a story's page is the two of them.
  render: () => (
    <>
      <Canvas />
      <StoryRoute />
    </>
  ),
  // The page under the toolbar is a part of the shell's grid: its canvas above, its panel below.
  decorators: [(Story) => <main className="turbobook-main h-[420px]">{Story()}</main>],
});

/** The canvas with the story's frame, and under it the tabs of the addon panels. A tab is a link, so the panel that is open is in the URL's query. */
export const Default = meta.story({
  play: async ({ canvas, userEvent, expect, waitFor, loaded }) => {
    // On a narrow screen the panel is a drawer, which the shell's bar opens: here it is closed.
    if (!isWide()) return expect(canvas.queryByRole('link', { name: 'Controls' })).toBeNull();
    expect(canvas.getByRole('link', { name: 'Controls' })).toHaveAttribute('aria-current', 'page');
    await userEvent.click(canvas.getByRole('link', { name: 'Actions' }));
    const { pathname, search } = loaded.manager.router.history.location;
    expect([pathname, search]).toEqual([`/story/${SHOWN}`, '?panel=actions']);
    await waitFor(() =>
      expect(canvas.getByRole('link', { name: 'Actions' })).toHaveAttribute('aria-current', 'page'),
    );
  },
});

/**
 * A tab says how its panel's fact went, before the panel is opened: how many, in the colour of the
 * status. The facts are of kinds the story page in the frame does not report itself: what it does
 * report takes the place of what the server said.
 */
export const TabsWithFacts = meta.story({
  parameters: page({
    panels: [
      ...PANELS,
      { name: 'contrast', title: 'Contrast', fact: 'fixture/contrast' },
      { name: 'coverage', title: 'Coverage', fact: 'fixture/coverage' },
      { name: 'design', title: 'Design', fact: 'fixture/design' },
    ],
    answers: {
      [`story/${SHOWN}`]: story(SHOWN, {
        title: 'Shadcn/Button',
        name: 'Variants',
        facts: {
          'core/test': { status: 'success', count: 12 },
          'fixture/contrast': { status: 'warning', count: 2 },
          'fixture/coverage': { status: 'error', count: 1 },
          'fixture/design': { status: 'pending' },
        },
      }),
    },
  }),
  play: ({ canvas, expect }) => {
    expect(canvas.getByLabelText('12 passed')).toHaveTextContent('12');
    if (!isWide()) return;
    expect(canvas.getByLabelText('2 warning')).toBeVisible();
    expect(canvas.getByLabelText('1 failed')).toBeVisible();
  },
});

/** A story that failed says so in a corner of the canvas. Here it is a story that does not exist: its page loads, and reports nothing. */
export const AStoryThatFailed = meta.story({
  parameters: page({
    url: '/story/no-such--story',
    answers: { 'story/no-such--story': story('no-such--story', { name: 'Gone' }) },
  }),
  play: async ({ canvas, expect }) => {
    expect(await canvas.findByTestId('story-status', {}, { timeout: 10_000 })).toHaveTextContent(
      'Story failed',
    );
  },
});

/** The `viewport` global is about the frame: the canvas gives it that size, on a surface of its own. A size of its own is written as Storybook writes it in a link. */
export const InAViewport = meta.story({
  parameters: page({ url: at(url, { globals: { viewport: { value: '320-240' } } }) }),
  play: ({ canvas, expect }) => {
    expect(canvas.getByTitle('Shadcn/Button / Variants').getBoundingClientRect().width).toBe(320);
  },
});

/** And so is `zoom`. */
export const Zoomed = meta.story({ parameters: page({ url: at(url, { globals: { zoom: 2 } }) }) });

/** The panel at the right of the canvas, as a browser remembers it. (From 600 px wide: below that the panel is a drawer.) */
export const PanelAtTheRight = meta.story({
  beforeEach: () => void (document.documentElement.dataset.panelPosition = 'right'),
  play: async ({ canvas, userEvent, expect }) => {
    if (!isWide()) return;
    await userEvent.click(canvas.getByRole('button', { name: 'Move addon panel to the bottom' }));
    expect(document.documentElement.dataset.panelPosition).toBeUndefined();
  },
});

/** A project without an addon that has a panel: the canvas has the page. */
export const WithoutPanels = meta.story({ parameters: page({ panels: [] }) });

/** A panel without a fact draws what its tab says itself: Actions counts the calls this tab heard. */
export const ATabThatCounts = meta.story({
  parameters: page({
    panels: [
      { name: 'controls', title: 'Controls' },
      { name: 'actions', title: 'Actions', badge: ActionsBadge },
      { name: 'interactions', title: 'Interactions', fact: 'core/test' },
    ],
    reports: [1, 2, 3].map((second) => ({
      def: actionCalls,
      storyId: SHOWN,
      value: { name: 'onClick', args: [], at: Date.UTC(2026, 0, 15, 9, 30, second) },
    })),
  }),
  play: ({ canvas, expect }) => {
    if (!isWide()) return;
    expect(canvas.getByLabelText('3 calls')).toHaveTextContent('3');
  },
});

/**
 * Tabs that do not fit scroll, and a button at the side that has more scrolls them on, as in
 * Storybook. The stylesheet knows which side has more, so the button is there from the first paint.
 */
export const TabsThatDoNotFit = meta.story({
  parameters: page({
    panels: [
      ...PANELS,
      ...['Accessibility', 'Visual tests', 'Design', 'Performance', 'Coverage'].map((title) => ({
        name: title.toLowerCase().replace(' ', '-'),
        title,
      })),
    ],
  }),
  decorators: [(Story) => <div className="w-[520px]">{Story()}</div>],
  play: async ({ canvas, userEvent, expect, waitFor }) => {
    if (!isWide()) return;
    const back = canvas.getByLabelText('Scroll backward');
    const on = canvas.getByLabelText('Scroll forward');
    // A scroll state is known after a layout.
    await waitFor(() =>
      expect([back, on].map((button) => getComputedStyle(button).display)).toEqual([
        'none',
        'flex',
      ]),
    );
    await userEvent.click(on);
    await waitFor(() => expect(getComputedStyle(back).display).toBe('flex'));
  },
});
