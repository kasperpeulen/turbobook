import preview from '#storybook';

import { DECLARED, PANELS, SHOWN, story } from '../../../.storybook/fixtures.ts';
import { at, inManager, NOT_IN_FRAMES, type Manager } from '../../../.storybook/in-manager.tsx';
import StoryRoute from './story.tsx';

const url = `/story/${SHOWN}/controls`;
/** A story's page at `url`: the story is a real one of this Storybook, so its frame has a page to show. */
const page = (more: Manager = {}) => ({
  ...NOT_IN_FRAMES,
  ...inManager({ path: 'story/$storyId/$panel', url, panels: PANELS, ...more, answers: { declared: DECLARED, [`story/${SHOWN}`]: story(SHOWN, { title: 'Kit/Button', name: 'Variants' }), ...more.answers } }),
});

const meta = preview.meta({
  title: 'Shell/StoryPage',
  component: StoryRoute,
  parameters: { layout: 'fullscreen', ...page() },
  // The page under the toolbar is a part of the shell's grid: its canvas above, its panel below.
  decorators: [(Story) => <main className="sb-main h-[420px]">{Story()}</main>],
});

/** The canvas with the story's frame, and under it the tabs of the addon panels. A tab is a link, so the panel that is open is in the URL. */
export const Default = meta.story({
  play: async ({ canvas, userEvent, expect, waitFor, loaded }) => {
    expect(canvas.getByRole('link', { name: 'Controls' })).toHaveAttribute('aria-current', 'page');
    await userEvent.click(canvas.getByRole('link', { name: 'Actions' }));
    expect(loaded.manager.router.history.location.pathname).toBe(`/story/${SHOWN}/actions`);
    await waitFor(() => expect(canvas.getByRole('link', { name: 'Actions' })).toHaveAttribute('aria-current', 'page'));
  },
});

/** A tab says how its panel's fact went, before the panel is opened: how many, in the colour of the status. */
export const TabsWithFacts = meta.story({
  parameters: page({
    panels: [...PANELS, { path: 'accessibility', title: 'Accessibility', fact: 'a11y/result' }, { path: 'coverage', title: 'Coverage', fact: 'coverage/result' }, { path: 'design', title: 'Design', fact: 'design/result' }],
    answers: {
      [`story/${SHOWN}`]: story(SHOWN, { title: 'Kit/Button', name: 'Variants', facts: { 'core/test': { status: 'success', count: 12 }, 'a11y/result': { status: 'warning', count: 2 }, 'coverage/result': { status: 'error', count: 1 }, 'design/result': { status: 'pending' } } }),
    },
  }),
  play: ({ canvas, expect }) => {
    expect(canvas.getByLabelText('12 passed')).toHaveTextContent('12');
    expect(canvas.getByLabelText('2 warning')).toBeVisible();
    expect(canvas.getByLabelText('1 failed')).toBeVisible();
  },
});

/** A story that failed says so in a corner of the canvas. Here it is a story that does not exist: its page loads, and reports nothing. */
export const AStoryThatFailed = meta.story({
  parameters: page({ url: '/story/no-such--story/controls', answers: { 'story/no-such--story': story('no-such--story', { name: 'Gone' }) } }),
  play: async ({ canvas, expect }) => {
    expect(await canvas.findByTestId('story-status', {}, { timeout: 10_000 })).toHaveTextContent('Story failed');
  },
});

/** The `viewport` global is about the frame: the canvas gives it that size, on a surface of its own. */
export const InAViewport = meta.story({
  parameters: page({ url: at(url, { globals: { viewport: { width: 320, height: 240 } } }) }),
  play: ({ canvas, expect }) => {
    expect(canvas.getByTitle('Kit/Button / Variants').getBoundingClientRect().width).toBe(322);
  },
});

/** And so is `zoom`. */
export const Zoomed = meta.story({ parameters: page({ url: at(url, { globals: { zoom: 2 } }) }) });

/** The panel at the right of the canvas, as a browser remembers it. (From 600 px wide: below that the panel is a drawer.) */
export const PanelAtTheRight = meta.story({
  beforeEach: () => void (document.documentElement.dataset.panelPosition = 'right'),
  play: async ({ canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Move addon panel to the bottom' }));
    expect(document.documentElement.dataset.panelPosition).toBeUndefined();
  },
});

/** A project without an addon that has a panel: the canvas has the page. */
export const WithoutPanels = meta.story({ parameters: page({ panels: [] }) });
