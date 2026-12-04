import preview from '#turbobook';

import { DECLARED, PANELS, ROWS, STATUSES, story } from '../../../.turbobook/fixtures.ts';
import { inManager, NOT_IN_FRAMES } from '../../../.turbobook/in-manager.tsx';
import Root from './root.tsx';
import StoryRoute from './story.tsx';

/** An example of this Turbobook itself, which the sidebar of the fixtures lists too: the frame has a real page to show. */
const SHOWN = 'example-button--primary';
const NEXT = 'example-button--secondary';

const meta = preview.meta({
  title: 'Shell/Shell',
  component: Root,
  parameters: {
    layout: 'fullscreen',
    ...NOT_IN_FRAMES,
    ...inManager({
      path: 'story/$storyId/$panel',
      url: `/story/${SHOWN}/controls`,
      page: StoryRoute,
      panels: PANELS,
      answers: { sidebar: ROWS, statuses: STATUSES, declared: DECLARED, [`story/${SHOWN}`]: story(SHOWN), [`story/${NEXT}`]: story(NEXT, { name: 'Secondary' }) },
    }),
  },
});

/**
 * Everything around a page: the sidebar, the toolbar, and here a story's page inside them. On a
 * screen under 600 px wide it is the page alone with a bar under it, and the sidebar and the panel
 * are drawers: the viewport menu of the toolbar shows that.
 */
export const Default = meta.story({
  play: async ({ canvas, userEvent, expect, loaded }) => {
    expect(canvas.getByRole('treeitem', { name: 'Primary' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(canvas.getByRole('treeitem', { name: 'Secondary' }));
    expect(loaded.manager.router.history.location.pathname).toBe(`/story/${NEXT}/controls`);
  },
});

/** The sidebar hidden, as a browser remembers it: the page has the whole width. The shortcut and the toolbar bring it back. */
export const WithoutTheSidebar = meta.story({
  beforeEach: () => void (document.documentElement.dataset.nav = 'hidden'),
  play: ({ canvas, expect }) => {
    expect(canvas.queryByRole('tree', { name: 'Stories' })).toBeNull();
    expect(canvas.getByRole('button', { name: 'Show sidebar' })).toBeVisible();
  },
});
