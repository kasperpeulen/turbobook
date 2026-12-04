import { PROJECT_TOOLS, SHOWN, TOOLS } from '../../../.turbobook/fixtures.ts';
import { at, inManager, isWide } from '../../../.turbobook/in-manager.tsx';
import preview from '../../../.turbobook/preview.tsx';
import { Toolbar } from './toolbar.tsx';

const meta = preview.meta({
  title: 'Shell/Toolbar',
  component: Toolbar,
  parameters: {
    layout: 'fullscreen',
    ...inManager({ tools: TOOLS, answers: { tools: PROJECT_TOOLS } }),
  },
  // The menus open under the strip.
  decorators: [(Story) => <div className="min-h-72">{Story()}</div>],
});

/** The built-in tools, an addon's switch (outline) and a menu of the project's own (theme). A switch sets a global, and the URL follows. */
export const Default = meta.story({
  play: async ({ canvas, userEvent, expect, waitFor, loaded }) => {
    const grid = canvas.getByRole('switch', { name: 'Grid' });
    expect(grid).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(grid);
    expect(grid).toHaveAttribute('aria-checked', 'true');
    await waitFor(() =>
      expect(loaded.manager.router.state.location.search.globals).toEqual({ grid: true }),
    );
    await userEvent.click(grid);
    await waitFor(() =>
      expect(loaded.manager.router.state.location.search.globals).toBeUndefined(),
    );
  },
});

/** A menu sets its global to the item that is chosen. One with no item for the project's own value has "Reset". */
export const AMenu = meta.story({
  play: async ({ canvas, screen, userEvent, expect, waitFor }) => {
    // While a menu is open, and until it has closed, the page under it takes no pointer.
    // A menu that closes fades out first, and on a busy machine that is slow: it is given the time.
    const closed = () =>
      waitFor(() => expect(screen.queryByRole('menu')).toBeNull(), { timeout: 5000 });
    await userEvent.click(canvas.getByRole('button', { name: 'Viewport' }));
    expect(await screen.findByRole('menuitem', { name: 'Reset viewport' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Tablet' }));
    await closed();
    // `dynamicTitle`: the toolbar shows what was chosen.
    await userEvent.click(canvas.getByRole('button', { name: 'Viewport: Tablet' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Reset viewport' }));
    await closed();
    expect(canvas.getByRole('button', { name: 'Viewport' })).toBeVisible();
    // The pointer and the focus are on the button, which shows its tooltip for that. The story ends without one.
    await userEvent.unhover(canvas.getByRole('button', { name: 'Viewport' }));
    canvas.getByRole('button', { name: 'Viewport' }).blur();
    await waitFor(() => expect(screen.queryByText('Viewport')).toBeNull(), { timeout: 5000 });
  },
});

export const AMenuThatIsOpen = meta.story({
  play: async ({ canvas, screen, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Theme: Light' }));
    await screen.findByRole('menu');
  },
});

/** A link is the whole state: the toolbar of a page that was opened with globals in its URL. */
export const GlobalsFromTheUrl = meta.story({
  parameters: inManager({
    tools: TOOLS,
    answers: { tools: PROJECT_TOOLS },
    url: at('/', {
      globals: { grid: true, outline: true, theme: 'dark', zoom: 1.5, background: '#333333' },
    }),
  }),
  play: ({ canvas, expect }) => {
    expect(canvas.getByRole('switch', { name: 'Grid' })).toHaveAttribute('aria-checked', 'true');
    expect(canvas.getByRole('button', { name: 'Theme: Dark' })).toBeVisible();
    expect(canvas.getByRole('button', { name: 'Zoom: 150%' })).toBeVisible();
  },
});

/** On a story's page two buttons are about its frame: run the story again, and open its own page. */
export const OnAStory = meta.story({
  args: { storyId: SHOWN },
  decorators: [
    (Story) => (
      <main className="turbobook-main h-32">
        {Story()}
        <div className="turbobook-canvas" />
      </main>
    ),
  ],
  play: ({ canvas, expect }) => {
    expect(canvas.getByRole('button', { name: 'Reload story' })).toBeVisible();
    expect(canvas.getByRole('link', { name: 'Open the story page in a new tab' })).toHaveAttribute(
      'href',
      expect.stringContaining(`/preview/${SHOWN}/`),
    );
  },
});

/** With the sidebar hidden, the toolbar has the way back to it. (From 600 px wide: below that the sidebar is a drawer.) */
export const SidebarHidden = meta.story({
  beforeEach: () => void (document.documentElement.dataset.nav = 'hidden'),
});

/** Sidebar and panel both hidden is full screen, and the last button leaves it. */
export const FullScreen = meta.story({
  beforeEach: () =>
    void Object.assign(document.documentElement.dataset, { nav: 'hidden', panel: 'hidden' }),
  play: async ({ canvas, userEvent, expect }) => {
    // A narrow screen has no full screen to leave: the sidebar and the panel are drawers there.
    if (!isWide())
      return expect(canvas.queryByRole('button', { name: 'Exit full screen' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Exit full screen' }));
    expect(document.documentElement.dataset.nav).toBeUndefined();
    expect(canvas.getByRole('button', { name: 'Enter full screen' })).toBeVisible();
  },
});

/** A tool whose icon the manager does not have shows its title: a project's is read from its preview file, which nothing checked against the icon set. */
export const AToolWithoutAnIcon = meta.story({
  parameters: inManager({
    answers: {
      tools: {
        tools: [
          { name: 'measure', reader: 'story', title: 'Measure' },
          {
            name: 'locale',
            reader: 'story',
            title: 'Locale',
            icon: 'no-such-icon',
            items: [
              { value: 'en', title: 'English' },
              { value: 'nl', title: 'Nederlands' },
            ],
          },
        ],
        initialGlobals: { locale: 'en' },
        problems: [],
      },
    },
  }),
});

/** A tool of the preview file that is not a literal is not drawn: the toolbar says where it is. */
export const ToolsNotRead = meta.story({
  parameters: inManager({
    tools: TOOLS,
    answers: {
      tools: {
        tools: [],
        initialGlobals: {},
        problems: [{ file: '.turbobook/preview.tsx', line: 12, message: 'this is not a literal' }],
      },
    },
  }),
  play: ({ canvas, expect }) => {
    expect(
      canvas.getByRole('img', { name: /Tools not shown\. \.turbobook\/preview\.tsx:12/ }),
    ).toBeVisible();
  },
});

export const NoTools = meta.story({});
