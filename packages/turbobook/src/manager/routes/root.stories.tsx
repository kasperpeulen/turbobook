import {
  PANELS,
  PROJECT_TOOLS,
  ROWS,
  STATUSES,
  story,
  TOOLS,
} from '../../../.turbobook/fixtures.ts';
import { inManager, isWide, NOT_IN_FRAMES } from '../../../.turbobook/in-manager.tsx';
import preview from '../../../.turbobook/preview.tsx';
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
      tools: TOOLS,
      answers: {
        sidebar: ROWS,
        statuses: STATUSES,
        tools: PROJECT_TOOLS,
        [`story/${SHOWN}`]: story(SHOWN),
        [`story/${NEXT}`]: story(NEXT, { name: 'Secondary' }),
      },
    }),
  },
});

/**
 * Everything around a page: the sidebar, the toolbar, and here a story's page inside them. On a
 * screen under 600 px wide it is the page alone with a bar under it, and the sidebar and the panel
 * are drawers: the viewport menu of the toolbar shows that, and the test goes through the drawer.
 */
export const Default = meta.story({
  play: async ({ canvas, userEvent, expect, waitFor, loaded }) => {
    if (!isWide()) {
      // The bar says where the page is, by the names of the sidebar, and opens the sidebar as a drawer.
      const bar = canvas.getByRole('button', { name: 'Open navigation menu' });
      expect(bar).toHaveTextContent('Example/Button/Primary');
      await userEvent.click(bar);
      expect(document.documentElement.dataset.drawer).toBe('nav');
      // What is behind it cannot be reached: the page and the bar are inert.
      expect(canvas.getByRole('main', { hidden: true })).toHaveAttribute('inert');
    }
    // A drawer slides in: its rows are there a moment later.
    expect(await canvas.findByRole('treeitem', { name: 'Primary' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await userEvent.click(canvas.getByRole('treeitem', { name: 'Secondary' }));
    expect(loaded.manager.router.history.location.pathname).toBe(`/story/${NEXT}/controls`);
    // A drawer has done its work once a page was chosen.
    await waitFor(() => expect(document.documentElement.dataset.drawer).toBeUndefined());
    expect(document.querySelector('[inert]')).toBeNull();
  },
});

/** The sidebar hidden, as a browser remembers it: the page has the whole width. The shortcut and the toolbar bring it back. */
export const WithoutTheSidebar = meta.story({
  beforeEach: () => void (document.documentElement.dataset.nav = 'hidden'),
  play: ({ canvas, expect }) => {
    expect(canvas.queryByRole('tree', { name: 'Stories' })).toBeNull();
    // On a narrow screen the sidebar is a drawer, and there is nothing to bring back.
    if (isWide()) expect(canvas.getByRole('button', { name: 'Show sidebar' })).toBeVisible();
  },
});
