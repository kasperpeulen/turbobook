// The README's diagrams, as data. `node docs/diagrams/draw.mjs` draws each one twice, for GitHub's
// light and dark theme, as `<name>.light.svg` and `<name>.dark.svg` next to this file.
//
// Most are a list of steps between lanes. A step is one of:
//   { from, to, text }     one runtime asks or tells another
//   { at, text }           work inside one runtime
//   { mark }               a moment worth naming (the story is on screen)
// `text` may hold `code`. Keep a step to one or two lines: the README says the rest.
// The first one is laid out by hand: boxes and arrows at the places given, 440 units wide.

const SERVER = { id: 'server', name: 'Server', sub: "Node, in the app's Vite", colour: 'server' };
const MANAGER = { id: 'manager', name: 'Manager', sub: 'the top page', colour: 'manager' };
const PAGE = { id: 'page', name: 'Story page', sub: 'in a frame', colour: 'page' };
const TURBOBOOK = [SERVER, MANAGER, PAGE];
// Storybook today, in the same three places, so two pictures can be read side by side.
const STORYBOOK = [{ ...SERVER, sub: 'or a file server' }, MANAGER, { ...PAGE, name: 'Preview', sub: 'iframe.html' }];

export const diagrams = {
  architecture: {
    alt: 'Three runtimes: the server, the manager and the story page. The server gives the manager pages and data, and says what changed. The manager gives a story page its state by navigating its frame to a URL. A story page reports with postMessage to whoever shows it. The story page and its modules are served by the app’s own Vite.',
    title: 'Three runtimes, and what crosses between them',
    height: 396,
    boxes: [
      { x: 14, y: 0, w: 352, h: 68, colour: 'server', name: 'Server', lines: ["Node: a Vite plugin in the app's own dev server", 'Owns the story index, component meta, reports'] },
      { x: 14, y: 164, w: 280, h: 68, colour: 'manager', name: 'Manager', lines: ['The top page, with its own React', 'Owns the session: story, args, globals'] },
      { x: 14, y: 328, w: 352, h: 68, colour: 'page', name: 'Story page', lines: ["In a frame, with the app's React", 'Runs one story. Owns nothing that outlives it'] },
    ],
    arrows: [
      { colour: 'server', points: [[34, 68], [34, 164]], at: [48, 100], label: ['Pages and data', 'HTML, and JSON at', '`api/<path>.json`'] },
      { colour: 'server', dashed: true, points: [[204, 68], [204, 164]], at: [218, 100], label: ['“This changed”', 'server-sent events,', 'in dev only'] },
      { colour: 'manager', points: [[34, 232], [34, 328]], at: [48, 264], label: ['Page state', 'a navigation of the', 'frame to a URL'] },
      { colour: 'page', points: [[204, 328], [204, 232]], at: [218, 264], label: ['Reports', '`postMessage` to', 'whoever shows it'] },
      { colour: 'server', points: [[366, 34], [398, 34], [398, 362], [366, 362]], at: [306, 182], label: ['Story pages', 'and modules,', 'served by the', "app's own Vite"] },
    ],
    foot: 'A static build is the server frozen as files: the same pages and the same answers, at the same addresses.',
  },

  'open-url-storybook': {
    alt: 'Opening a story URL in Storybook today: an empty page, then the manager’s JavaScript, then the index, then the preview frame, its JavaScript, the index again and the story. Each step is found by running the one before.',
    title: 'You open the URL of a story',
    subtitle: 'Storybook today: each step is found by running the one before',
    lanes: STORYBOOK,
    steps: [
      { from: 'server', to: 'manager', text: 'The same HTML for every URL: an empty `<div id="root">`' },
      { from: 'manager', to: 'server', text: "Loads the manager's JavaScript and runs it" },
      { from: 'manager', to: 'server', text: 'Fetches `index.json`, for the sidebar' },
      { from: 'manager', to: 'page', text: 'Renders the UI, and in it the frame: `iframe.html?id=…`' },
      { from: 'page', to: 'server', text: "Loads the preview's JavaScript and runs it" },
      { from: 'page', to: 'server', text: 'Fetches `index.json` again, then imports the story' },
      { mark: 'The story is painted' },
      { from: 'page', to: 'manager', dashed: true, text: 'Says what the story is (`storyPrepared`): now the Controls panel has its rows' },
    ],
  },

  'open-url-turbobook': {
    alt: 'Opening a story URL in Turbobook: the server sends the complete page, the browser fetches everything the page names in one wave, and the story page loads at the same time.',
    title: 'You open the URL of a story',
    subtitle: 'Turbobook: the first HTML is the whole page, and names all it needs',
    lanes: TURBOBOOK,
    steps: [
      { from: 'server', to: 'manager', text: 'The complete page for this URL: sidebar, toolbar, the panel with its values, the frame' },
      { mark: 'The manager is painted, and it is final' },
      { from: 'manager', to: 'server', text: 'One wave: the scripts, styles, fonts and data the HTML names' },
      { from: 'page', to: 'server', text: 'At the same time: the story page, which preloads the modules of its story' },
      { mark: 'The story is painted' },
      { from: 'page', to: 'manager', dashed: true, text: 'Reports its run: `postMessage`. Nothing on screen changes' },
    ],
  },

  'switch-story': {
    alt: 'Switching a story in Turbobook: the manager navigates the frame, the story page takes the navigation in place, imports the next story and runs it.',
    title: 'You click another story',
    lanes: TURBOBOOK,
    steps: [
      { from: 'manager', to: 'server', text: 'On hover already: fetches the answers of the next page, `api/story/<id>.json`' },
      { from: 'manager', to: 'page', text: 'Navigates the frame: `navigation.navigate(url, { info: { sb: 2 } })`' },
      { at: 'page', text: 'Sees the mark and takes the navigation in place: the same document, no reload' },
      { from: 'page', to: 'server', text: 'Imports the next story: `<url>/entry.js`' },
      { mark: 'The next story is painted' },
      { from: 'page', to: 'manager', dashed: true, text: 'Reports the new run: `postMessage`' },
    ],
    foot: 'A page that cannot take the navigation (it is broken, or on another origin) is loaded fresh by the browser, at the same URL.',
  },

  'change-control': {
    alt: 'Changing a control in Turbobook: the session in the tab changes at once, the frame is navigated to the next URL at most 15 times a second, the story renders again, and the manager’s own URL follows.',
    title: 'You type in a control',
    lanes: TURBOBOOK,
    steps: [
      { at: 'manager', text: 'The session changes, in the tab: the control shows the new value at once' },
      { from: 'manager', to: 'page', text: 'Navigates the frame to `…/?args={"label":"Hello"}`, at most once per 66 ms' },
      { at: 'page', text: 'Same story, other args: renders again. Not a new run, so play does not play again' },
      { mark: 'The story shows the new value' },
      { at: 'manager', text: "125 ms after the last change: the manager's own URL gets `?args=…` too, so a link is the whole state" },
    ],
  },

  'save-file': {
    alt: 'Saving a file in dev: Vite updates the story page in place, the server works out which stories the file reaches from Vite’s module graph, and tells every open manager which answers to ask again.',
    title: 'You save a file, in dev',
    lanes: TURBOBOOK,
    steps: [
      { from: 'server', to: 'page', text: "Vite's hot update: a component renders again, a story file runs its story again" },
      { mark: 'The story shows the change' },
      { at: 'server', text: "Reads from Vite's module graph which stories the file reaches, and bumps `story:<id>` for each" },
      { from: 'server', to: 'manager', dashed: true, text: 'The change signal: the addresses that were computed from that key' },
      { from: 'manager', to: 'server', text: 'Asks again for the ones it holds: `api/controls/<id>.json`' },
    ],
  },
};
