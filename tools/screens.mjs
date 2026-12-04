// What `pnpm compare` looks at: the screens it captures on both sides, and the landmarks it measures
// on each of them. This is the file to edit when you add a screen or build a part of the UI.

/** The frame the story is in, on each side. */
export const frame = { real: '#storybook-preview-iframe', proto: 'iframe[data-story-frame]' };

/**
 * Named parts of the UI, and how to find each with a Playwright locator. One function when it finds
 * the part on both sides, else [real, prototype]. Prefer a role and an accessible name: when the
 * prototype gives a part the name the real one has, one function is enough.
 *
 * A name without a colon is an area, found from the page. Its box gets its own pixel score, and
 * `--area` crops to it. "area: part" is a part of that area, found from the area. Both also get the
 * story's frame as a second argument.
 *
 * A part that is on one side only is reported as missing. A part that is on neither is skipped.
 */
export const landmarks = {
  sidebar: [(page) => page.getByRole('banner', { name: 'Storybook' }), (page) => page.getByRole('navigation', { name: 'Stories' })],
  'sidebar: brand': (sidebar) => sidebar.getByRole('link', { name: 'Storybook', exact: true }),
  'sidebar: settings button': (sidebar) => sidebar.getByRole('switch', { name: 'Settings' }),
  'sidebar: search field': (sidebar) => sidebar.getByRole('searchbox'),
  'sidebar: tag filter button': (sidebar) => sidebar.getByRole('button', { name: 'Tag filters' }),
  'sidebar: row "Example"': [(sidebar) => sidebar.getByRole('row', { name: 'Example', exact: true }), (sidebar) => sidebar.getByRole('button', { name: 'Example', exact: true })],
  'sidebar: row "Button"': [(sidebar) => sidebar.getByRole('row', { name: 'Button', exact: true }), (sidebar) => sidebar.getByRole('button', { name: 'Button', exact: true })],
  'sidebar: row "Secondary"': [(sidebar) => sidebar.getByRole('row', { name: 'Secondary', exact: true }), (sidebar) => sidebar.getByRole('link', { name: 'Secondary', exact: true })],
  'sidebar: row "Counter"': [(sidebar) => sidebar.getByRole('row', { name: 'Counter', exact: true }), (sidebar) => sidebar.getByRole('button', { name: 'Counter', exact: true })],
  'sidebar: selected row': [(sidebar) => sidebar.getByRole('row', { selected: true }), (sidebar) => sidebar.locator('[aria-current=page]')],
  'sidebar: first search result': (sidebar) => sidebar.getByRole('option'),

  toolbar: (page) => page.getByRole('toolbar'),
  'toolbar: reload': (toolbar) => toolbar.getByRole('button', { name: 'Reload story' }),
  'toolbar: grid': [(toolbar) => toolbar.getByRole('switch', { name: 'Grid visibility' }), (toolbar) => toolbar.getByRole('button', { name: 'Show grid' })],
  'toolbar: background': [(toolbar) => toolbar.getByRole('button', { name: 'Preview background' }), (toolbar) => toolbar.getByRole('button', { name: 'Switch background' })],
  'toolbar: measure': (toolbar) => toolbar.getByRole('switch', { name: 'Measure tool' }),
  'toolbar: outline': (toolbar) => toolbar.getByRole('switch', { name: 'Outline tool' }),
  'toolbar: viewport': [(toolbar) => toolbar.getByRole('button', { name: 'Viewport size' }), (toolbar) => toolbar.getByRole('button', { name: 'Change viewport' })],
  'toolbar: vision': (toolbar) => toolbar.getByRole('button', { name: 'Vision filter' }),
  'toolbar: open alone': [(toolbar) => toolbar.getByRole('button', { name: 'Open in isolation mode' }), (toolbar) => toolbar.getByRole('button', { name: 'Open the story page in a new tab' })],
  'toolbar: zoom': (toolbar) => toolbar.getByRole('switch', { name: 'Change zoom level' }),
  'toolbar: full screen': [(toolbar) => toolbar.getByRole('button', { name: 'Enter full screen' }), (toolbar) => toolbar.getByRole('button', { name: 'Full screen' })],

  // What a step opened: a menu, a dialog, or a list of options (but not a control that is a list).
  popup: (page) => page.getByRole('menu').or(page.getByRole('dialog')).or(page.locator('[role=listbox]')),

  canvas: [(page) => page.getByRole('main', { name: 'Main preview area' }), (page) => page.getByTestId('canvas')],
  'canvas: story frame': (canvas) => canvas.locator('iframe'),
  'canvas: story': (canvas, story) => story.locator('#storybook-root'),
  'canvas: first button in the story': (canvas, story) => story.locator('#storybook-root').getByRole('button'),

  panel: [(page) => page.getByRole('region', { name: 'Addon panel' }), (page) => page.getByRole('region', { name: 'Addons' })],
  'panel: tabs': [(panel) => panel.getByRole('tablist'), (panel) => panel.getByRole('navigation', { name: 'Addon panels' })],
  'panel: Controls tab': [(panel) => panel.getByRole('tab', { name: 'Controls' }), (panel) => panel.getByRole('link', { name: 'Controls' })],
  'panel: Actions tab': [(panel) => panel.getByRole('tab', { name: 'Actions' }), (panel) => panel.getByRole('link', { name: 'Actions' })],
  'panel: Interactions tab': (panel) => panel.getByRole('tab', { name: 'Interactions' }),
  'panel: Code tab': (panel) => panel.getByRole('tab', { name: 'Code' }),
  'panel: Accessibility tab': (panel) => panel.getByRole('tab', { name: 'Accessibility' }),
  'panel: move button': (panel) => panel.getByRole('button', { name: 'Move addon panel' }),
  'panel: hide button': (panel) => panel.getByRole('button', { name: 'Hide addon panel' }),
  'panel: controls table': (panel) => panel.getByRole('table'),
  'panel: reset controls button': (panel) => panel.getByRole('button', { name: 'Reset controls' }),
  'panel: column header "Name"': (panel) => panel.getByRole('columnheader', { name: 'Name' }),
  'panel: first name cell': (panel) => panel.getByRole('cell').nth(0),
  'panel: first control cell': (panel) => panel.getByRole('cell').nth(1),
  'panel: text control': (panel) => panel.getByPlaceholder('Edit string...'),
  'panel: color control': (panel) => panel.getByPlaceholder('Choose color...'),
  'panel: first action': [(panel) => panel.getByRole('tree'), (panel) => panel.getByTestId('action')],

  // The real Storybook draws a docs page inside the story's frame, the prototype draws it itself.
  docs: [(page, story) => story.locator('.sbdocs-content'), (page) => page.getByTestId('docs')],
  'docs: title': (docs) => docs.getByRole('heading', { level: 1 }),
  'docs: first paragraph': (docs) => docs.getByRole('paragraph'),
  'docs: first story': [(docs) => docs.locator('.sbdocs-preview'), (docs) => docs.getByTestId('docs-story')],
  'docs: props table': [(docs) => docs.locator('.docblock-argstable'), (docs) => docs.getByTestId('docs-props')],
  'docs: heading "Stories"': (docs) => docs.getByRole('heading', { name: 'Stories', level: 2 }),
};

// The two sides keep their state in different places, so a screen says where it is on each side.
// When the prototype's URLs change shape, these three functions are what changes.

/** A story, with a panel open. `real` and `proto` are appended to that side's URL. */
const story = (id, { panel = 'controls', real = '', proto = '' } = {}) => ({
  real: `?path=/story/${id}${real}`,
  proto: `story/${id}/${panel}${proto}`,
});
const docs = (id) => ({ real: `?path=/docs/${id}`, proto: `docs/${id}` });
const narrow = { width: 390, height: 844 };

const button = 'example-button--primary';
const counter = 'fixture-deep-deeper-deepest-counter';

/**
 * A screen: `name`, where it is on each side, and optionally `width`, `height` and `steps`.
 * The name starts with the part of the UI it is about, so that `pnpm compare sidebar` runs the
 * sidebar's screens. Steps run on both sides and name a landmark:
 * { click }, { hover }, { fill, with }, or { press: 'Escape' }.
 *
 * A side can also be { url, storage }: `storage` is put in local storage before the page loads.
 */
export const screens = [
  { name: 'shell-story', ...story(button) },
  { name: 'shell-full-screen', ...story(button, { real: '&full=1', proto: '?full=1' }) },
  { name: 'shell-panel-right', ...story(button, { real: '&panel=right' }) },
  { name: 'shell-not-found', ...story('nope--nope') },
  { name: 'shell-tablet', ...story(button), width: 768, height: 1024 },
  { name: 'shell-narrow', ...story(button), ...narrow },
  { name: 'shell-narrow-docs', ...docs('example-button--docs'), ...narrow },

  { name: 'sidebar-deep-tree', ...story(`${counter}--default`) },
  { name: 'sidebar-row-hover', ...story(button), steps: [{ hover: 'sidebar: row "Secondary"' }] },
  { name: 'sidebar-collapsed', ...story(button), steps: [{ click: 'sidebar: row "Example"' }] },
  { name: 'sidebar-search-results', ...story(button), steps: [{ fill: 'sidebar: search field', with: 'lo' }] },
  { name: 'sidebar-search-nothing', ...story(button), steps: [{ fill: 'sidebar: search field', with: 'zzzz' }] },
  { name: 'sidebar-tag-filter', ...story(button), steps: [{ click: 'sidebar: tag filter button' }] },
  { name: 'sidebar-settings-menu', ...story(button), steps: [{ click: 'sidebar: settings button' }] },

  { name: 'toolbar-background-menu', ...story(button), steps: [{ click: 'toolbar: background' }] },
  { name: 'toolbar-viewport-menu', ...story(button), steps: [{ click: 'toolbar: viewport' }] },
  { name: 'toolbar-zoom-menu', ...story(button), steps: [{ click: 'toolbar: zoom' }] },
  { name: 'toolbar-viewport-mobile', ...story(button, { real: '&globals=viewport.value:mobile1', proto: '?vp=mobile' }) },
  { name: 'toolbar-dark-background-grid', ...story(button, { real: '&globals=backgrounds.value:dark;backgrounds.grid:!true', proto: '?bg=dark&grid=1' }) },

  { name: 'controls-button', ...story(button) },
  { name: 'controls-every-type', ...story('fixture-every-control--filled') },
  { name: 'controls-unset', ...story('fixture-every-control--unset') },
  { name: 'controls-edited', ...story(button, { real: '&args=label:Hello;size:large', proto: `?args=${encodeURIComponent('{"label":"Hello","size":"large"}')}` }) },
  { name: 'controls-none', ...story('example-page--logged-out') },

  { name: 'actions-empty', ...story(button, { panel: 'actions' }), steps: [{ click: 'panel: Actions tab' }] },
  { name: 'actions-calls', ...story(button, { panel: 'actions' }), steps: [{ click: 'panel: Actions tab' }, { click: 'canvas: first button in the story' }] },
  { name: 'interactions-passed', ...story(`${counter}--play-passes`), steps: [{ click: 'panel: Interactions tab' }] },
  { name: 'interactions-failed', ...story(`${counter}--play-fails`), steps: [{ click: 'panel: Interactions tab' }] },

  { name: 'story-throws', ...story(`${counter}--throws`) },
  { name: 'story-layout-fullscreen', ...story('example-page--logged-in') },
  { name: 'story-layout-padded', ...story(`${counter}--default`) },

  { name: 'docs-generated', ...docs('example-button--docs') },
  { name: 'docs-every-control', ...docs('fixture-every-control--docs') },
  { name: 'docs-many-stories', ...docs('example-swatch--docs') },
  { name: 'docs-written', ...docs('introduction--docs') },
];
