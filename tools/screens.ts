// What `pnpm compare` looks at: the screens it captures on both sides, and the landmarks it measures
// on each of them. This is the file to edit when you add a screen or build a part of the UI.
import type { Locator, Page } from 'playwright-core';

/** Finds a part of the UI: an area from the page, a part of an area from that area. */
type Find = (from: Page | Locator) => Locator;

/** The real Storybook draws stories and docs pages in this frame. */
export const realFrame = '#storybook-preview-iframe';

/** What a step opened and lies over the page: a menu, a dialog, or a list of options (but not a control that is a list). */
export const popup = '[role=menu], [role=dialog], dialog[open], [role=listbox]';

/** The row of one arg in the Controls panel. */
const controlsRow =
  (arg: string): Find =>
  (panel) =>
    panel.getByRole('row', { name: new RegExp(`^${arg}\\b`) });

/**
 * Named parts of the UI, and how to find each with a Playwright locator. One function when it finds
 * the part on both sides, else [real, prototype]. Prefer a role and an accessible name: when the
 * prototype gives a part the name the real one has, one function is enough.
 *
 * A name without a colon is an area, found from the page. Its box gets its own pixel score, and
 * `--area` crops to it. "area: part" is a part of that area, found from the area.
 *
 * A part that is found on one side only is reported. A part that is found on neither is skipped.
 */
export const landmarks = {
  sidebar: [
    (page) => page.getByRole('banner', { name: 'Storybook' }),
    (page) => page.getByRole('navigation', { name: 'Stories' }),
  ],
  'sidebar: brand': [
    (sidebar) => sidebar.getByRole('link', { name: 'Storybook', exact: true }),
    (sidebar) => sidebar.getByRole('link', { name: 'Turbobook', exact: true }),
  ],
  'sidebar: settings button': [
    (sidebar) => sidebar.getByRole('switch', { name: 'Settings' }),
    (sidebar) => sidebar.getByRole('button', { name: 'Settings' }),
  ],
  'sidebar: search field': [
    (sidebar) => sidebar.getByRole('searchbox'),
    (sidebar) => sidebar.getByRole('combobox', { name: 'Find components' }),
  ],
  'sidebar: tag filter button': (sidebar) => sidebar.getByRole('button', { name: 'Tag filters' }),
  'sidebar: row "Example"': [
    (sidebar) => sidebar.getByRole('row', { name: 'Example', exact: true }),
    (sidebar) => sidebar.getByRole('treeitem', { name: 'Example', exact: true }),
  ],
  'sidebar: row "Button"': [
    (sidebar) => sidebar.getByRole('row', { name: 'Button', exact: true }),
    (sidebar) => sidebar.getByRole('treeitem', { name: 'Button', exact: true }),
  ],
  'sidebar: row "Secondary"': [
    (sidebar) => sidebar.getByRole('row', { name: 'Secondary', exact: true }),
    (sidebar) => sidebar.getByRole('treeitem', { name: 'Secondary', exact: true }),
  ],
  'sidebar: row "Counter"': [
    (sidebar) => sidebar.getByRole('row', { name: 'Counter', exact: true }),
    (sidebar) => sidebar.getByRole('treeitem', { name: 'Counter', exact: true }),
  ],
  'sidebar: selected row': [
    (sidebar) => sidebar.getByRole('row', { selected: true }),
    (sidebar) => sidebar.getByRole('treeitem', { selected: true }),
  ],
  'sidebar: first search result': (sidebar) => sidebar.getByRole('option'),

  toolbar: (page) => page.getByRole('toolbar'),
  'toolbar: reload': (toolbar) => toolbar.getByRole('button', { name: 'Reload story' }),
  'toolbar: grid': [
    (toolbar) => toolbar.getByRole('switch', { name: 'Grid visibility' }),
    (toolbar) => toolbar.getByRole('switch', { name: 'Grid' }),
  ],
  'toolbar: background': [
    (toolbar) => toolbar.getByRole('button', { name: 'Preview background' }),
    (toolbar) => toolbar.getByRole('button', { name: 'Background' }),
  ],
  'toolbar: measure': (toolbar) => toolbar.getByRole('switch', { name: 'Measure tool' }),
  'toolbar: outline': [
    (toolbar) => toolbar.getByRole('switch', { name: 'Outline tool' }),
    (toolbar) => toolbar.getByRole('switch', { name: 'Outline' }),
  ],
  'toolbar: viewport': [
    (toolbar) => toolbar.getByRole('button', { name: 'Viewport size' }),
    (toolbar) => toolbar.getByRole('button', { name: 'Viewport' }),
  ],
  'toolbar: vision': (toolbar) => toolbar.getByRole('button', { name: 'Vision filter' }),
  // The project's own menu. The real Storybook names its button after what is chosen ("Light Light"), the prototype "Theme: Light".
  'toolbar: theme': [
    (toolbar) => toolbar.getByRole('button', { name: /^(Light|Dark)\b/ }),
    (toolbar) => toolbar.getByRole('button', { name: /^Theme\b/ }),
  ],
  'toolbar: open alone': [
    (toolbar) => toolbar.getByRole('button', { name: 'Open in isolation mode' }),
    (toolbar) => toolbar.getByRole('link', { name: 'Open the story page in a new tab' }),
  ],
  'toolbar: zoom': [
    (toolbar) => toolbar.getByRole('switch', { name: 'Change zoom level' }),
    (toolbar) => toolbar.getByRole('button', { name: 'Zoom' }),
  ],
  'toolbar: full screen': (toolbar) => toolbar.getByRole('button', { name: /full screen/i }),

  popup: (page) => page.locator(popup),

  canvas: [
    (page) => page.getByRole('main', { name: 'Main preview area' }),
    (page) => page.getByTestId('canvas'),
  ],
  'canvas: story frame': (canvas) => canvas.locator('iframe'),
  'canvas: first button in the story': (canvas) =>
    canvas.frameLocator('iframe').locator('#storybook-root, #turbobook-root').getByRole('button'),

  panel: [
    (page) => page.getByRole('region', { name: 'Addon panel' }),
    (page) => page.getByRole('region', { name: 'Addons' }),
  ],
  'panel: tabs': [
    (panel) => panel.getByRole('tablist'),
    (panel) => panel.getByRole('navigation', { name: 'Addon panels' }),
  ],
  // A tab's name can end in a count: "Controls 4".
  'panel: Controls tab': [
    (panel) => panel.getByRole('tab', { name: /^Controls/ }),
    (panel) => panel.getByRole('link', { name: /^Controls/ }),
  ],
  'panel: Actions tab': [
    (panel) => panel.getByRole('tab', { name: /^Actions/ }),
    (panel) => panel.getByRole('link', { name: /^Actions/ }),
  ],
  'panel: Interactions tab': [
    (panel) => panel.getByRole('tab', { name: /^Interactions/ }),
    (panel) => panel.getByRole('link', { name: /^Interactions/ }),
  ],
  'panel: Code tab': (panel) => panel.getByRole('tab', { name: /^Code/ }),
  'panel: Accessibility tab': (panel) => panel.getByRole('tab', { name: /^Accessibility/ }),
  'panel: move button': (panel) => panel.getByRole('button', { name: 'Move addon panel' }),
  'panel: hide button': (panel) => panel.getByRole('button', { name: 'Hide addon panel' }),
  'panel: controls table': (panel) => panel.getByRole('table'),
  'panel: reset controls button': (panel) => panel.getByRole('button', { name: 'Reset controls' }),
  'panel: column header "Name"': (panel) => panel.getByRole('columnheader', { name: 'Name' }),
  'panel: first name cell': (panel) => panel.getByRole('cell').nth(0),
  'panel: first control cell': (panel) => panel.getByRole('cell').nth(1),
  // The row of a string arg: "label" of the button, "text" of the "Every control" stories.
  'panel: text control': (panel) =>
    panel.getByRole('row', { name: /^(label|text)\b/ }).getByRole('textbox'),
  'panel: color control': (panel) => panel.getByPlaceholder('Choose color...'),
  'panel: first action': [
    (panel) => panel.getByRole('tree'),
    (panel) => panel.getByTestId('action'),
  ],
  // The rows of the "Every control" stories that a screen scrolls to.
  'panel: row "date"': controlsRow('date'),
  'panel: row "file"': controlsRow('file'),
  'panel: row "inlineRadio"': controlsRow('inlineRadio'),
  'panel: row "inlineCheck"': controlsRow('inlineCheck'),
  'panel: row "multiSelect"': controlsRow('multiSelect'),

  // The real Storybook draws a docs page inside its frame, the prototype draws it itself.
  docs: [
    (page) => page.frameLocator(realFrame).locator('.sbdocs-content'),
    (page) => page.getByTestId('docs'),
  ],
  'docs: title': (docs) => docs.getByRole('heading', { level: 1 }),
  'docs: first paragraph': (docs) => docs.getByRole('paragraph'),
  'docs: first story': [
    (docs) => docs.locator('.sbdocs-preview'),
    (docs) => docs.getByTestId('docs-story'),
  ],
  'docs: props table': [
    (docs) => docs.locator('.docblock-argstable'),
    (docs) => docs.locator('[data-testid=docs-props], [data-testid=docs-controls]'),
  ],
  'docs: heading "Stories"': (docs) => docs.getByRole('heading', { name: 'Stories', level: 2 }),
} satisfies Record<string, Find | [Find, Find]>;

export type Landmark = keyof typeof landmarks;
/** An action of a Playwright locator that needs no argument. */
export type Action =
  | 'click'
  | 'dblclick'
  | 'hover'
  | 'focus'
  | 'check'
  | 'uncheck'
  | 'scrollIntoViewIfNeeded';
export type Step =
  | { press: string }
  | { fill: Landmark; with: string }
  | { [Name in Action]?: Landmark };
export type Screen = {
  name: string;
  real: string;
  proto: string;
  width?: number;
  height?: number;
  steps?: Step[];
};

// The two sides keep their state in different places, so a screen says where it is on each side.
// The shape of the prototype's URLs is in `story` and `docs`, and in the state that a screen adds.

/** A story, with a panel open. `real` and `proto` are appended to that side's URL. */
export const story = (id: string, { panel = 'controls', real = '', proto = '' } = {}) => ({
  real: `?path=/story/${id}${real}`,
  proto: `story/${id}/${panel}${proto}`,
});
export const docs = (id: string) => ({ real: `?path=/docs/${id}`, proto: `docs/${id}` });
const narrow = { width: 390, height: 844 };
/** The prototype's globals in its URL: the values themselves, in the contract's encoding. */
const globals = (values: Record<string, unknown>) =>
  `?globals=${encodeURIComponent(JSON.stringify(values))}`;

const button = 'example-button--primary';
const counter = 'fixture-deep-deeper-deepest-counter';
const everyControl = 'fixture-every-control';
// The panel shows four rows of controls at a time. These are the rows to scroll to, to have seen all fourteen.
const laterRows = ['date', 'file', 'inlineRadio', 'inlineCheck', 'multiSelect'] as const;

/**
 * A screen: `name`, where it is on each side, and optionally `width`, `height` and `steps`.
 * The name starts with the part of the UI it is about, so that `pnpm compare sidebar` runs the
 * sidebar's screens.
 *
 * A step runs on both sides, on a landmark: { click }, { hover }, { scrollIntoViewIfNeeded } or any
 * other action of a Playwright locator that needs no argument, { fill, with }, or { press: 'Escape' } for a key.
 */
export const screens: Screen[] = [
  { name: 'shell-story', ...story(button) },
  { name: 'shell-full-screen', ...story(button), steps: [{ press: 'Alt+KeyF' }] },
  { name: 'shell-not-found', ...story('nope--nope') },
  { name: 'shell-tablet', ...story(button), width: 768, height: 1024 },
  { name: 'shell-narrow', ...story(button), ...narrow },
  { name: 'shell-narrow-docs', ...docs('example-button--docs'), ...narrow },

  { name: 'sidebar-deep-tree', ...story(`${counter}--default`) },
  { name: 'sidebar-row-hover', ...story(button), steps: [{ hover: 'sidebar: row "Secondary"' }] },
  { name: 'sidebar-collapsed', ...story(button), steps: [{ click: 'sidebar: row "Example"' }] },
  {
    name: 'sidebar-search-results',
    ...story(button),
    steps: [{ fill: 'sidebar: search field', with: 'lo' }],
  },
  {
    name: 'sidebar-search-nothing',
    ...story(button),
    steps: [{ fill: 'sidebar: search field', with: 'zzzz' }],
  },
  {
    name: 'sidebar-tag-filter',
    ...story(button),
    steps: [{ click: 'sidebar: tag filter button' }],
  },
  {
    name: 'sidebar-settings-menu',
    ...story(button),
    steps: [{ click: 'sidebar: settings button' }],
  },

  { name: 'toolbar-background-menu', ...story(button), steps: [{ click: 'toolbar: background' }] },
  { name: 'toolbar-viewport-menu', ...story(button), steps: [{ click: 'toolbar: viewport' }] },
  { name: 'toolbar-zoom-menu', ...story(button), steps: [{ click: 'toolbar: zoom' }] },
  { name: 'toolbar-theme-menu', ...story(button), steps: [{ click: 'toolbar: theme' }] },
  {
    name: 'toolbar-theme-dark',
    ...story(button, { real: '&globals=theme:dark', proto: globals({ theme: 'dark' }) }),
  },
  {
    name: 'toolbar-viewport-mobile',
    ...story(button, {
      real: '&globals=viewport.value:mobile1',
      proto: globals({ viewport: { value: 'mobile1' } }),
    }),
  },
  {
    name: 'toolbar-dark-background-grid',
    ...story(button, {
      real: '&globals=backgrounds.value:dark;backgrounds.grid:!true',
      proto: globals({ backgrounds: { value: 'dark', grid: true } }),
    }),
  },
  {
    name: 'toolbar-outline',
    ...story(button, { real: '&globals=outline:!true', proto: globals({ outline: true }) }),
  },
  { name: 'toolbar-docs', ...docs('example-button--docs') },

  { name: 'controls-button', ...story(button) },
  {
    name: 'controls-edited',
    ...story(button, {
      real: '&args=label:Hello;size:large',
      proto: `?args=${encodeURIComponent('{"label":"Hello","size":"large"}')}`,
    }),
  },
  { name: 'controls-none', ...story('example-page--logged-out') },
  { name: 'controls-every-type', ...story(`${everyControl}--filled`) },
  ...laterRows.map((row): Screen => ({
    name: `controls-every-type-${row}`,
    ...story(`${everyControl}--filled`),
    steps: [{ scrollIntoViewIfNeeded: `panel: row "${row}"` }],
  })),
  { name: 'controls-unset', ...story(`${everyControl}--unset`) },
  ...laterRows.map((row): Screen => ({
    name: `controls-unset-${row}`,
    ...story(`${everyControl}--unset`),
    steps: [{ scrollIntoViewIfNeeded: `panel: row "${row}"` }],
  })),

  {
    name: 'actions-empty',
    ...story(button, { panel: 'actions' }),
    steps: [{ click: 'panel: Actions tab' }],
  },
  {
    name: 'actions-calls',
    ...story(button, { panel: 'actions' }),
    steps: [{ click: 'panel: Actions tab' }, { click: 'canvas: first button in the story' }],
  },
  {
    name: 'interactions-passed',
    ...story(`${counter}--play-passes`),
    steps: [{ click: 'panel: Interactions tab' }],
  },
  {
    name: 'interactions-failed',
    ...story(`${counter}--play-fails`),
    steps: [{ click: 'panel: Interactions tab' }],
  },

  { name: 'story-throws', ...story(`${counter}--throws`) },
  { name: 'story-layout-fullscreen', ...story('example-page--logged-in') },
  { name: 'story-layout-padded', ...story(`${counter}--default`) },

  { name: 'docs-generated', ...docs('example-button--docs') },
  { name: 'docs-every-control', ...docs(`${everyControl}--docs`) },
  { name: 'docs-many-stories', ...docs('example-swatch--docs') },
  { name: 'docs-written', ...docs('introduction--docs') },
];
