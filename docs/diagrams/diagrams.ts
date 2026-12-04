// The README's diagrams, as data. `pnpm node docs/diagrams/draw.ts` draws each one twice, for GitHub's
// light and dark theme, as `<name>.light.svg` and `<name>.dark.svg` next to this file.
//
// Three kinds:
//   timeline   moments on one axis of time, a row per side
//   picture    boxes and arrows laid out by hand, 400 units wide
//   lanes      a list of steps between lanes. An arrow goes from who acts to whom it asks or tells,
//              also when the answer is the point of the step. A step is one of:
//                { from, to, text }     one runtime asks or tells another
//                { at, text }           work inside one runtime
//                { mark }               a moment worth naming (the story is on screen)
// A text may hold `code`. Keep a step to one or two lines: the README says the rest.

export type Colour = 'server' | 'manager' | 'page' | 'other' | 'good' | 'brand';
/** Without a title the card is the picture alone: the README's heading above it says what it is of. */
type Card = { alt: string; title?: string; subtitle?: string; foot?: string };

export type Timeline = Card & {
  type: 'timeline';
  /** What a mark is, and how it is drawn. The last mark of a row is drawn filled, with its number in full. */
  kinds: Record<string, { name: string; shape: 'diamond' | 'ring' | 'dot' }>;
  rows: { name: string; colour: Colour; marks: { at: number; kind: string }[] }[];
};
export type Picture = Card & {
  type: 'picture';
  height: number;
  boxes: {
    x: number;
    y: number;
    w: number;
    h: number;
    colour: Colour;
    dashed?: boolean;
    name: string;
    lines: string[];
  }[];
  /** `wire` is the number drawn on the arrow: the same wire has the same number wherever it runs. */
  arrows: {
    from: [number, number];
    to: [number, number];
    colour: Colour;
    dashed?: boolean;
    wire?: number;
    side?: 'left' | 'right';
    label: string[];
  }[];
};
type Lane = { id: string; name: string; sub: string; colour: Colour };
type Step =
  | { from: string; to: string; text: string; dashed?: boolean }
  | { at: string; text: string }
  | { mark: string };
export type Lanes = Card & { type: 'lanes'; lanes: Lane[]; steps: Step[] };
export type Diagram = Timeline | Picture | Lanes;

// The numbers of the timeline, in milliseconds since the navigation started. They are three rows
// of the table under "How fast" in the README (story painted, the manager's first paint, the story's
// iframe is requested), and the first of them is also in the README's opening lines: change all
// three places together, then draw again.
const MEASURED = {
  storybook: { asked: 78, manager: 112, story: 254 },
  turbobook: { asked: 10, manager: 40, story: 81 },
};
const marks = (side: (typeof MEASURED)['storybook']) => [
  { at: side.asked, kind: 'asked' },
  { at: side.manager, kind: 'manager' },
  { at: side.story, kind: 'story' },
];

const SERVER: Lane = { id: 'server', name: 'Server', sub: "in the app's Vite", colour: 'server' };
const MANAGER: Lane = { id: 'manager', name: 'Manager', sub: 'the top page', colour: 'manager' };
const PAGE: Lane = { id: 'page', name: 'Story page', sub: 'in a frame', colour: 'page' };
const TURBOBOOK = [SERVER, MANAGER, PAGE];
// Storybook today, in the same three places, so two pictures can be read one after the other.
const STORYBOOK = [
  { ...SERVER, sub: 'or a file server' },
  MANAGER,
  { ...PAGE, name: 'Preview', sub: '`iframe.html`' },
];

export const diagrams: Record<string, Diagram> = {
  'how-fast': {
    type: 'timeline',
    alt: `Opening the URL of one story with nothing cached. Storybook 11.1: the story's iframe is requested at ${MEASURED.storybook.asked} ms, the manager paints at ${MEASURED.storybook.manager} ms, the story is painted at ${MEASURED.storybook.story} ms. Turbobook: ${MEASURED.turbobook.asked} ms, ${MEASURED.turbobook.manager} ms and ${MEASURED.turbobook.story} ms.`,
    title: 'You open the URL of one story, nothing cached',
    subtitle:
      'The same stories, the same file server, the same Chrome. Milliseconds since the navigation started.',
    kinds: {
      asked: { name: "The story's iframe is requested", shape: 'diamond' },
      manager: { name: "The manager's first paint", shape: 'ring' },
      story: { name: 'The story is painted', shape: 'dot' },
    },
    rows: [
      { name: 'Storybook 11.1 alpha', colour: 'other', marks: marks(MEASURED.storybook) },
      { name: 'Turbobook', colour: 'brand', marks: marks(MEASURED.turbobook) },
    ],
  },

  architecture: {
    type: 'picture',
    alt: 'Three runtimes: the server, the manager and the story page. Wire 1: the server answers the manager over HTTP. Wire 2: a host navigates a story page to a URL. Wire 3: the story page sends messages to its host. Wire 3 has two listeners: the manager’s frame, which keeps what it hears in the tab, and a runner, whose results the server keeps.',
    title: 'Three runtimes, three wires, two listeners',
    height: 388,
    boxes: [
      {
        x: 12,
        y: 0,
        w: 376,
        h: 64,
        colour: 'server',
        name: 'Server',
        lines: [
          "Node: a Vite plugin in the app's own dev server",
          'Owns what it reads from source, and the results of runs',
        ],
      },
      {
        x: 12,
        y: 150,
        w: 180,
        h: 88,
        colour: 'manager',
        name: 'Manager',
        lines: ['The top page, own React', 'Owns the session:', 'story, args, globals'],
      },
      {
        x: 208,
        y: 150,
        w: 180,
        h: 88,
        colour: 'other',
        name: 'Runner',
        lines: ['A second host', "Today: the server's own", 'headless Chrome'],
      },
      {
        x: 12,
        y: 324,
        w: 376,
        h: 64,
        colour: 'page',
        name: 'Story page',
        lines: [
          "One story, in a frame, with the app's own React",
          'Owns nothing that outlives it. Its input is its URL',
        ],
      },
    ],
    arrows: [
      {
        from: [36, 64],
        to: [36, 150],
        colour: 'server',
        wire: 1,
        label: ['Pages and answers', 'over HTTP'],
      },
      {
        from: [360, 150],
        to: [360, 64],
        colour: 'other',
        side: 'left',
        label: ['Results of runs,', 'kept by the server'],
      },
      { from: [36, 238], to: [36, 324], colour: 'manager', wire: 2, label: ['a URL'] },
      { from: [112, 324], to: [112, 238], colour: 'page', wire: 3, label: ['messages'] },
      { from: [232, 238], to: [232, 324], colour: 'manager', wire: 2, label: ['a URL'] },
      { from: [308, 324], to: [308, 238], colour: 'page', wire: 3, label: ['messages'] },
    ],
  },

  'open-url-storybook': {
    type: 'lanes',
    alt: 'Opening a story URL in Storybook today: an empty page, then the manager’s JavaScript, then the preview frame and the index, then the preview’s JavaScript, the index once more and the story. The frame and the story are only found by running JavaScript.',
    title: 'Storybook today',
    subtitle: 'The frame and the story are only found by running JavaScript.',
    lanes: STORYBOOK,
    steps: [
      {
        from: 'manager',
        to: 'server',
        text: 'Asks for the URL. The answer is the same for every URL: an empty `<div id="root">`',
      },
      { from: 'manager', to: 'server', text: "Loads the manager's JavaScript and runs it" },
      { from: 'manager', to: 'page', text: 'Renders, and creates the frame: `iframe.html`' },
      { from: 'manager', to: 'server', text: 'Fetches `index.json`, for the sidebar' },
      { mark: 'The manager is painted' },
      { from: 'page', to: 'server', text: "Loads the preview's JavaScript and runs it" },
      { from: 'page', to: 'server', text: 'Fetches `index.json` too, then imports the story' },
      {
        from: 'page',
        to: 'manager',
        dashed: true,
        text: 'Says the story is prepared (`STORY_PREPARED`): only now the Controls panel has its values',
      },
      { mark: 'The story is painted' },
    ],
  },

  'open-url-turbobook': {
    type: 'lanes',
    alt: 'Opening a story URL in Turbobook: the server sends the complete page, the browser fetches everything the page names in one wave, and the story page loads in that same wave.',
    title: 'Turbobook',
    subtitle: 'The first HTML is the whole page, and names all it needs.',
    lanes: TURBOBOOK,
    steps: [
      {
        from: 'manager',
        to: 'server',
        text: 'Asks for the URL. The answer is the complete page: sidebar, toolbar, the panel with its values, the frame',
      },
      {
        from: 'manager',
        to: 'server',
        text: "One wave: the scripts, the stylesheet, the fonts and the sidebar's list, all named in the HTML",
      },
      {
        from: 'page',
        to: 'server',
        text: 'In that same wave: the story page, whose head preloads every module of its story',
      },
      { mark: 'The manager is painted, complete' },
      { mark: 'The story is painted' },
      {
        from: 'page',
        to: 'manager',
        dashed: true,
        text: 'Reports its run to its host: `postMessage`',
      },
    ],
  },

  'switch-story': {
    type: 'lanes',
    alt: 'Switching a story in Turbobook: the manager navigates the frame it already has, the story page intercepts the navigation, imports the next story and runs it.',
    lanes: TURBOBOOK,
    steps: [
      {
        from: 'manager',
        to: 'server',
        text: "On hover already: fetches the next page's answers, `api/story/<id>.json`",
      },
      {
        from: 'manager',
        to: 'page',
        text: "Navigates the frame it already has to the next story's URL, marked `{ turbobook: 2 }`",
      },
      { at: 'page', text: 'Intercepts the marked navigation: the same document, no reload' },
      {
        from: 'page',
        to: 'server',
        text: 'Imports the next story. The story before stays on screen until it is ready',
      },
      { mark: 'The next story is painted' },
      { from: 'page', to: 'manager', dashed: true, text: 'Reports the new run' },
    ],
    foot: 'A page that cannot intercept (no Navigation API, another origin, a broken page) is loaded fresh by the browser: same URL, same result.',
  },

  'change-control': {
    type: 'lanes',
    alt: 'Changing a control in Turbobook: the session in the tab changes at once, the frame is navigated to the next URL at most once per 66 milliseconds, the story renders again, and the manager’s own URL follows.',
    lanes: TURBOBOOK,
    steps: [
      {
        at: 'manager',
        text: "The session changes in the tab's memory, at once: the control stays smooth",
      },
      {
        from: 'manager',
        to: 'page',
        text: 'Navigates the frame to `…/?args={"label":"Hello"}`: at most once per 66 ms, always the last value',
      },
      { at: 'page', text: 'Same story, other args: it renders again. It does not run again' },
      { mark: 'The story shows the new value' },
      {
        at: 'manager',
        text: "125 ms after the last change the manager's own URL follows: a copied link is the whole state",
      },
    ],
  },

  'save-file': {
    type: 'lanes',
    alt: 'Saving a file in dev: Vite updates the story page in place, the server learns from Vite’s module graph which stories load the file, and tells every open manager which answers to ask again.',
    lanes: TURBOBOOK,
    steps: [
      {
        from: 'server',
        to: 'page',
        text: "Vite's own hot update. A component: Fast Refresh. A story file: the story runs again in place",
      },
      { mark: 'The story shows the change' },
      { at: 'server', text: "Learns from Vite's module graph which stories load that file" },
      {
        from: 'server',
        to: 'manager',
        dashed: true,
        text: 'Tells every open manager which answers to ask again',
      },
      {
        from: 'manager',
        to: 'server',
        text: 'Asks again for the ones it holds: `api/controls/<id>.json`',
      },
    ],
  },
};
