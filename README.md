# Turbobook

Turbobook is Storybook rebuilt from scratch, as a prototype. It asks one question: **how fast could Storybook be if it were built today**, on the current web platform and current libraries, with no earlier decision to keep?

It is not a product and nobody uses it. It exists to learn what Storybook's architecture could be. This page is the explanation: how fast it is, why, what that costs, and for every choice what Storybook does today.

In the code the old names are still there: the package is `sb`, the dev server serves it under `/__storybook/`, and the UI says "Storybook". A rename is being designed (SB-2685).

<!-- EDITOR: everything in an HTML comment like this one is a note for the editor of this page, and goes before the merge. Each section below starts with its claim. After it: CODE = the real code that shows it, DRAW = what a drawing of it would have to show. -->

## How fast

Both columns show **the same story files** (68 stories and 5 docs pages, in `host/src/stories`), built as a static site, served by the same file server, loaded in the same Chrome with nothing cached.

| The URL of one story, nothing cached | Storybook 11.1 | Turbobook |
| -- | -- | -- |
| Story painted, this machine | 295 ms | 92 ms |
| Story painted, CPU 4 times slower | 1,350 ms | 379 ms |
| Story painted, Fast 4G | 2,169 ms | 556 ms |
| The manager's first paint, this machine | 128 ms | 44 ms |
| The story's page is asked for at | 92 ms | 12 ms |
| The manager's JavaScript, gzip | 984 KB in 48 files | 236 KB in 4 files |
| The story page's requests, gzip | 852 KB in 18 requests | 244 KB in 12 requests |
| JavaScript switched off | an empty page | the complete page |

And where it is **not** faster, or worse:

| | Storybook 11.1 | Turbobook |
| -- | -- | -- |
| Switch to another story, click to painted | 32 ms | 32 ms |
| The static site of these 68 stories | 8.5 MB in 120 files | 22 MB in 815 files |
| A static site of 2,000 stories | not measured | 676 MB in 18,826 files |

**How this was measured.** On 4 December 2026, on `main` at `fe767e5`, on an Apple M5 Pro with Chrome 158.

- Storybook is 11.1.0-alpha.0 with the docs and accessibility addons, built by `pnpm --dir real build` from the same story files. Turbobook has seven addons listed, an accessibility check among them.
- Both sites are served by `tools/serve.mjs` (a plain file server with gzip).
- `tools/profile.mjs` loads the URL in a new browser context, so with an empty cache. "Story painted" is one frame after the story's root element got its first child, inside the frame. Each number is the median of 7 loads. That was done three times, with the two sides taking turns, and the table gives the middle one of the three.
- Other agents were running browsers on the machine. So read small differences as noise. Between the three rounds the same build moved by about 10 ms for Turbobook and 50 ms for Storybook on this machine (85 to 94 ms, 262 to 316 ms), by a quarter on the slowed CPU (350 to 431 ms, 1,223 to 1,632 ms), and by 1 to 2% on Fast 4G. Every difference in the first table is a factor of three or more.
- "Switch" is `tools/switch-compare.mjs`: a real click on the sidebar's row of another Button story, until the frame has painted that story. 20 switches, three times: the median was 32 ms on both, every time. That is two frames of the screen, which is as fine as this measurement gets. Both switch inside a live frame, so no difference was expected.
- The 2,000 stories are generated light stories (`tools/generate.mjs`), measured in pull request 14. Storybook was not built at that size.

**What the comparison is not.**

- **Turbobook has fewer features.** An inventory counted about 60 basic features of Storybook (SB-2636). Turbobook has the sidebar with search and a tag filter, the toolbar, Controls, Actions, Interactions with a step debugger, an accessibility check, docs pages, a narrow layout and a static build. It has no test widget, no composition of several Storybooks, no theming, no onboarding, one renderer (React) and one bundler (Vite). Storybook's 984 KB carries all of that.
- **Turbobook's numbers grow with it.** The first prototype painted a story in 67 ms with 178 KB of manager JavaScript. Sixteen pull requests later it is 92 ms and 236 KB.
- **Painted is not interactive.** The table says when the story is on the screen, not when the manager's buttons answer.
- **A default Storybook is not slower or faster than this one.** A freshly installed Storybook 11.1 with its 8 example stories and its default addons paints its story in 309 ms, with 1,165 KB of manager JavaScript.

### Why it is faster

Five things, each a section below.

1. **The server sends the complete page for a URL.** The sidebar, the toolbar, the panel with its values and the frame of the story are in the first HTML. So the browser asks for the story's page 12 ms after the navigation started. In Storybook the manager's JavaScript has to load and run before there is a frame: 92 ms. ([3](#3-the-server-renders-the-whole-page-for-a-url))
2. **The page names everything it needs.** Scripts, stylesheet, fonts and the one data request are in the HTML's head, so the browser fetches them in one go. No request is found only by running an earlier one. The same holds for a story page.
3. **The manager is one graph.** The core, every addon's panel and the UI library go through one build on the user's machine. What nobody imports is not there. ([2](#2-the-manager-is-linked-as-one-graph-on-the-users-machine))
4. **A story page loads what its story uses.** A story without a play function loads no test library. A story page is the story's file, React, and a small runtime. ([9](#9-a-play-function-gets-its-tools-from-its-context))
5. **Nothing arrives after the first paint.** No skeleton, no spinner, no panel that fills in. That is not a speed in milliseconds, it is why the page feels done when it shows. The product owner's rule: "Ik hou niet van schillen met waterfalls" (no shells with waterfalls).

### What the speed costs

- **A static site has a page per URL**, and the open panel is part of the URL. Every story times every panel is a file. ([11](#11-a-static-build-is-the-server-frozen-as-files))
- **A headless browser at build time**, and on `main` also in dev: some of what a first paint shows is only known once a story has run. ([12](#12-what-only-a-run-knows-the-servers-own-browser))
- **The manager is built on the user's machine**, 0.2 s at start and after every change to an addon. ([2](#2-the-manager-is-linked-as-one-graph-on-the-users-machine))
- **A story follows a dragged control 15 times a second**, not on every frame. ([4](#4-page-state-is-a-url-and-the-manager-navigates-the-frame))
- **Some things are declared twice**: a toolbar menu in `vite.config.ts` and its decorator in the preview file; an addon in both. ([7](#7-what-the-manager-shows-without-running-a-story-is-declared-in-node), [8](#8-an-addon-is-a-manifest-and-up-to-three-halves))
- **Vite only, CSF4 only, React only.** ([15](#15-what-was-left-out-on-purpose))

Not every choice was made for speed. Where one was made because it is simpler or more correct, its section says so.

## How to read the rest

Every choice has a status, and they are kept apart:

- **Built**: on `main`, and checked there.
- **Decided, not built**: the product owner decided it; the code does not do it yet.
- **Built, in doubt**: on `main`, and someone with a good argument advises to take it out.
- **Open**: a question that is his and that he has not answered.

[Where it stands](#where-it-stands) lists all of them in one place. That section is the one to update when something lands.

## The architecture on one page

**Three runtimes, and each owns one kind of state.**

| Runtime | What it is | Owns |
| -- | -- | -- |
| **Server** | Node: a Vite plugin in the app's own dev server | What is read from source (the story index, component meta), and what runs it started itself reported |
| **Manager** | The top page, with its own React | The session: which story, its args, the globals, the layout |
| **Story page** | A page that shows one story, in a frame, with the app's React | Nothing that outlives it |

A **static build** is the server frozen as files. It is not a fourth runtime.

**Four things cross, each in one way.**

| From → to | What | How |
| -- | -- | -- |
| Server → manager | The page for a URL, and data | HTML, and JSON at `<base>/api/<path>.json` |
| Server → manager | "This changed" | Server-sent events that name the JSON to ask again (dev only) |
| Manager → story page | Page state: story, args, globals | A navigation of the frame to a URL |
| Story page → whoever shows it | Reports, proposals, key presses | `window.parent.postMessage` |

Nothing else crosses. There is no channel, no WebSocket of our own, no shared store, and no message from the manager down to a story page.

<!-- EDITOR DRAW: the central drawing of the page. Three boxes: Server (Node, in the app's Vite), Manager (top page, own React), Story page (frame, the app's React). Arrows exactly as the table above: Server→Manager "HTML for a URL + JSON answers" and "change signal (SSE, dev)"; Manager→Story page "navigates the frame to a URL"; Story page→Manager "postMessage: reports, proposals, keys". Also worth showing: the story page's modules come from the same Vite server (the app's own client environment), and the server's own browser is a SECOND host of the same story page (dotted, marked "in doubt"). A static build = the Server box replaced by "files". CODE: packages/sb/src/shared/contracts.ts sections 2, 3, 6 are these crossings as types. -->

**The words this page uses.**

- **Story page**: the page that shows one story. Storybook's `iframe.html`. Its URL is `<base>/preview/<story id>/?args=…&globals=…`.
- **Frame**: the `<iframe>` in the manager that holds a story page.
- **Host**: whoever shows a story page and listens to it. The manager's frame is one. The server's browser and a test runner are others.
- **Page state**: a story id, args and globals. It is always a URL.
- **Session**: what one browser tab holds: the globals, and for every story the args that replace its own.
- **Run**: one go of a story, from loading it to the end of its play function.
- **Report**: what a run says. A **fact** is replaced by the next one (how the render ended, the height). A **stream** is appended to (the steps of a play function).
- **Answer**: the JSON at one address of the server's API.
- **Link**: to build the manager on the user's machine, as one module graph.
- **Tool**: something in the toolbar that sets a global.

## The life of what a user does

Seven things a user does, and what happens for each. File names are from `packages/sb/`.

### Open a URL

**The server answers with the complete page, and the browser needs one more wave of requests.**

In dev, for `http://localhost:6700/__storybook/story/example-button--primary/controls`:

1. The request reaches the app's own Vite dev server. The plugin's middleware takes everything under `/__storybook/` (`plugin/dev.ts`).
2. The manager's server makes a router for this URL and runs the loaders of its routes: the root (sidebar rows, statuses, the toolbar), the story, and the open panel (`src/manager/server.tsx`, `router.tsx`).
3. A loader asks the server's API. On the server that is a function call in the same process, not a request (`answerWith` in `src/manager/read.ts`).
4. The API reads what it needs: the story index from the story files' text, the component's props from TypeScript, and what the story's last run reported (`plugin/server-api.ts`).
5. React renders the whole route tree to a string. The HTML has the sidebar, the toolbar, the Controls table with its values, and `<iframe src="/__storybook/preview/example-button--primary/">`. Its head names the stylesheet, the fonts, every script, and `api/sidebar.json`. The answers the loaders got are in the page too.
6. The browser paints. At the same time it fetches the scripts and the frame's page.
7. The story page is served by the same Vite server (`plugin/story-page.ts`). It is a root element and one script, and its head preloads every module the story will import. The script reads the story from its own URL, imports `entry.js` next to it, and runs the story (`src/preview/page.ts`).
8. The story page reports to its parent: `loading`, what the story is made of, `rendered`, its height, `played`.
9. The manager's script brings the page to life, starts with the answers that came in the page, and fetches nothing again. It opens the change signal.

<!-- EDITOR DRAW: a sequence over time with three lanes (Browser/manager page, Server, Story page in the frame). What it must show: ONE round trip gives the whole page; then ONE parallel wave (scripts + stylesheet + fonts + sidebar.json + the frame's page); the story page's own wave; then postMessage upward. Contrast worth drawing next to it, Storybook today: HTML shell → manager JS → runs → fetch index.json → creates iframe → iframe.html → preview JS → fetch index.json again → import story → render. Measured starts for both are in the table at the top ("the story's page is asked for at"). CODE for the head: `Document` in src/manager/routes/root.tsx. CODE for the story page's preload list: createStoryPages in plugin/story-page.ts. -->

What the head of that page looks like, from `src/manager/routes/root.tsx`:

```tsx
{styles.map((href) => <link key={href} rel="stylesheet" href={href} precedence="default" />)}
{fonts.map((href) => <link key={href} rel="preload" as="font" type="font/woff2" crossOrigin="" href={href} />)}
{/* Every row of the sidebar is not in this page. It is fetched next to the scripts, not after them. */}
{partial && <link rel="preload" as="fetch" crossOrigin="" href={`${page.basename}/api/sidebar.json`} />}
{modules.map((href) => <link key={href} rel="modulepreload" href={href} />)}
```

Two things in step 4 are in doubt: where "what the story's last run reported" comes from, and whether a page may wait for it. See [12](#12-what-only-a-run-knows-the-servers-own-browser).

### Switch to another story

**The manager navigates the frame it already has. The story page takes the navigation without loading again.**

1. A click on a sidebar row is a link of the router. Hovering it already fetched the next story's answers (`story/<id>.json` and the open panel's).
2. The route's components render with the new story id. The frame component computes the next story page URL.
3. It navigates the frame: `frame.contentWindow.navigation.navigate(url, { history: 'replace', info: { sb: 2 } })` (`src/shared/navigate.ts`).
4. The story page listens for `navigate`, sees the mark `{ sb: 2 }`, and intercepts. It imports the next story's `entry.js` and runs it. The story before stays on the page until the next one is ready, so the canvas is never empty.
5. If the page cannot intercept, the browser loads the URL as a fresh page. That is the same URL, so it shows the same story.

### Change a control

**The session changes in the tab at once. Both URLs follow it.**

1. The control calls `setArgs({ label: 'Hello' })` (`useArgs` in `src/manager/session.ts`).
2. The session holds it, in the tab's memory. The control shows the new value on the same frame.
3. The frame component sees a new page state, so a new story page URL. It navigates the frame, at most once every 66 ms, always with the last value.
4. The story page intercepts. Same story, other args: it renders again. It does not run again: the component keeps its state and the play function does not play.
5. The manager's own URL gets `?args={"label":"Hello"}` when the session has been still for 125 ms. So the URL can be copied and is the whole state.

<!-- EDITOR DRAW: one source, two followers. Box "Session (tab memory)" in the middle. Arrow in from "a control / a tool / a proposal of the story". Arrow out to "the frame's URL (≤ 1 navigation per 66 ms)" → story page renders again. Arrow out to "the manager's URL (after 125 ms still)" → shareable link; and back in: "a link, Back, Forward, a page load → the URL is read into the session". CODE: update() and the currententrychange listener in src/manager/session.ts; the throttle in src/manager/components/story-frame.tsx. -->

### Set a toolbar global

**The same path as a control. A tool is data, and the story reads the global.**

1. The toolbar was drawn from a list the server has: `api/declared.json`. A tool is `{ global: 'theme', title: 'Theme', items: [...] }`.
2. Choosing "Dark" sets the session's global `theme` to `'dark'`.
3. From here it is a control's path: the frame is navigated to `…/?globals={"theme":"dark"}`, the story renders again, the manager's URL follows.
4. In the story page a decorator of the project reads `globals.theme`.

### Run a play function

**The story page hands the play function its tools. What the tools are asked to do is reported as steps.**

1. A story with a play function loads the test libraries while its loaders run. A story without one never loads them.
2. After the story is shown, the page calls `play({ canvas, userEvent, expect, step, … })`.
3. Each call of a tool is two reports in the stream `core/steps`: one when it starts, one when it ends.
4. When the test is over, the page says it once more as one fact, `core/test`: passed or failed, how many steps, and the steps.
5. The `afterEach` hooks that take no tool run. The accessibility addon's check is one, and reports the fact `a11y/result`.
6. The run's last word is `core/render` with `played` or `failed`.
7. In the manager, the Interactions panel shows the stream as it arrives. Its tab shows the count from `core/test`.

### Save a file in dev

**What happens depends on which graph the file is in.**

- **A component.** Vite's Fast Refresh in the story page. It renders again. It is not a run.
- **A story file or the preview file.** The story's `entry.js` accepts the hot update, and the story runs again in place.
- **Either of them, on the server.** The plugin hears the change from Vite. It works out which stories load that file, from Vite's module graph. For each it bumps the key `story:<id>`. The change signal tells every open manager which answers were computed from that key, and a manager asks again for the ones it holds.
- **An addon's panel or the manager's own source.** The manager is linked again (about 0.2 s) and the page reloads. The manager has no hot module replacement.
- **The plugin, or an addon's manifest.** Restart the dev server.

### Build a static site

**The build asks the same server for everything, and writes the answers as files.**

`vite build --mode storybook` does this, in order (`plugin/build.ts`):

1. Links the manager, as dev does.
2. Bundles the story pages with the app's own Vite: one chunk per story file, and the page's script.
3. Writes a page and an `entry.js` for every story.
4. Runs every story once in a headless Chrome, from the files it just wrote, and keeps what they report.
5. Writes every `GET` of the API as a file at its own address: `api/story/<id>.json`.
6. Asks the manager's server for the page of every URL, and writes each as `index.html`.

A plain file server is all it needs afterwards.

## The choices

Fifteen choices. For each: what Storybook does today, what Turbobook does, why, and what it costs. What is said about Storybook was checked in its source (11.1.0-alpha.0, `code/core` and `code/addons`); the file is named where it is not obvious.

### 1. Storybook is a Vite plugin in the app's own dev server

**Status: built.**

**Storybook today.** A command of its own, `storybook dev`, starts a server of its own. That server starts Vite in middleware mode for the preview (`builders/builder-vite/src/vite-server.ts`), with a config that Storybook derives from the app's and from its presets (`viteFinal`). There is a second builder for webpack.

**Turbobook.** One line in the app's `vite.config.ts`:

```ts
// host/vite.config.ts
export default defineConfig({
  plugins: [
    react(),
    storybook({
      stories: ['src/**/*.stories.tsx', 'src/**/*.docs.md'],
      addons: ['sb-addon-controls', 'sb-addon-actions', 'sb-addon-interactions', 'sb-addon-docs', 'sb-addon-outline', 'sb-addon-a11y', '../outside-addon/addon.ts'],
    }),
  ],
});
```

`vite` then serves the app at `/` and Turbobook at `/__storybook/`. `vite build --mode storybook` writes the static site.

**Why.** A story page is the app's code, so it should be compiled by the app's own Vite, with its plugins, aliases and hot updates, and not by a copy of that config. And the server can then read Vite's module graph: that is how it knows which stories a saved file reaches ([12](#12-what-only-a-run-knows-the-servers-own-browser)). This choice is for simplicity more than for speed.

**What it costs.**

- Vite only. Webpack users are dropped. Not measured against webpack.
- The manager must not be touched by the app's Vite config. It took a build of its own to get that ([2](#2-the-manager-is-linked-as-one-graph-on-the-users-machine)).
- How long the dev server takes to start was not measured against `storybook dev`.

### 2. The manager is linked as one graph, on the user's machine

**Status: built.**

**Storybook today.** The manager is built before it is published. On the user's machine each addon's manager entry is bundled into a file of its own with esbuild (`core/src/builder-manager`). Addons do not import React or Storybook's API: they get them from globals such as `__REACT__` and `__STORYBOOK_API__` (`core/src/manager/globals/globals.ts`). In the browser each addon registers its panels and tools at run time.

**Turbobook.** When the dev server or a build starts, the core, both manager halves of every addon and the project's `.storybook/manager.*` go through **one Vite build** with a config of the plugin's own and none of the app's (`plugin/link.ts`). It builds two things from one graph: the files the browser loads, and the module the server renders pages with. An addon's panel is plain imports:

```tsx
// packages/addon-controls/src/panel.tsx
import { api, read, useArgs, useParams, useSuspenseQuery, type LoaderArgs } from 'sb/manager';
```

**Why.**

- **Less JavaScript.** One React, one UI library, one stylesheet, and nothing that no page imports: 236 KB in 4 files against 984 KB in 48 files. A panel costs what it adds: the Interactions panel is 3.7 KB (pull request 16).
- **The server can render an addon's panel**, because the panel is in the server's module too. Without that there is no complete first page ([3](#3-the-server-renders-the-whole-page-for-a-url)).
- **An addon needs no build and no package.** `outside-addon/` is a folder with no `package.json` and no dependencies, and it works.

**What it costs.**

- A link on the user's machine: ⟦LINK_MS⟧ here, at start and after every change to an addon's source. A link that fails prints the error and the page stays as it was.
- The manager has no hot module replacement: after a link the page reloads.
- The dev server's memory grows with every link, to about 2 GB after 200 saves. Not solved.
- A third party's panel runs in the manager's own graph, with the manager's React. That is not isolated, and it ties an addon to the manager's versions. Whether a panel should be a frame instead is [open](#where-it-stands).
- An addon's server file is bundled into the server's module too. A second opinion showed what that breaks: a server file that imported `vite` bundled 3.2 MB and the dev server exited at start (SB-2680). To be changed.
- Only addons inside this workspace were tried. Nobody decided what an addon from npm ships.

<!-- EDITOR DRAW: two graphs that never mix. Left: "the manager's graph" = core + addons' panels + addons' server files + .storybook/manager.* → one Vite build with the plugin's own config → (a) browser files (4 scripts, 1 stylesheet) and (b) one server module that renders pages. Right: "the app's graph" = story files + preview file + addons' story-page halves → the app's own Vite (dev: unbundled with HMR; build: one chunk per story file). CODE: plugin/link.ts (createBuilder with environments client and ssr), plugin/routes.ts (the two generated entries). -->

### 3. The server renders the whole page for a URL

**Status: built.**

**Storybook today.** Every URL gets the same HTML: an empty `<div id="root">` and module scripts (`core/assets/server/template.ejs`). The manager renders in the browser (`createRoot` in `core/src/manager/index.tsx`). It then fetches `index.json` for the sidebar. The preview fetches `index.json` again. The Controls panel has its rows once the preview has prepared the story and said so over the channel (`STORY_PREPARED`).

**Turbobook.** The server renders the complete page for each URL. With JavaScript switched off the page is all there: sidebar, toolbar, the panel with its values, the frame.

A route has a loader that makes sure its data is there, and a component that reads it. Both run on the server and in the browser, from one file:

```tsx
// packages/sb/src/manager/routes/story.tsx
export const loader = ({ params, context }: LoaderArgs) => context.queryClient.fetchQuery(storyOf(params.storyId));

export default function StoryRoute() {
  const { storyId } = useParams();
  const { data: story } = useSuspenseQuery(storyOf(storyId));
  …
}
```

Three rules keep the first paint final:

- **A page carries the answers it shows.** The browser starts with them and fetches nothing again.
- **A part of a page that was not rendered on the server stops a static build**, and the dev server warns. That is a component that read data no loader had asked for (`LEFT_TO_THE_BROWSER` in `src/manager/server.tsx`).
- **What only a browser knows is not rendered by React.** The layout a browser remembers (sidebar width, panel position) is put on `<html>` by a small script in the head, before the first paint, and the stylesheet does the rest.

One exception: the sidebar's rows. A page has the rows it shows, and the browser fetches all of them once, next to its scripts. Otherwise every page would grow with the number of stories.

The page is rendered to a string and sent whole. It is not streamed: a second opinion measured that a streamed part holds the manager's script back until the stream ends, and a static file cannot stream (SB-2676).

**Why.** It is the largest part of the speed: see the table at the top. And it is the product owner's first rule.

**What it costs.**

- The server has to know everything a first paint shows. That one demand shapes choices [7](#7-what-the-manager-shows-without-running-a-story-is-declared-in-node), [11](#11-a-static-build-is-the-server-frozen-as-files) and [12](#12-what-only-a-run-knows-the-servers-own-browser).
- A page is larger than a shell: a story's page is 68.5 KB of HTML, 12.4 KB gzip (pull request 14).
- A static file is the same for every query. So a link to a static site that carries args or globals paints the story's own values first and applies the query when the page has come to life (`src/manager/client.tsx`).

### 4. Page state is a URL, and the manager navigates the frame

**Status: built.** One question about it is [open](#where-it-stands).

**Storybook today.** The manager and the preview talk over a channel, by `postMessage` (`core/src/channels`). The manager sends events down: `setCurrentStory`, `updateStoryArgs`, `updateGlobals`. The preview holds the args and globals in stores of its own (`ArgsStore`, `GlobalsStore` in `core/src/preview-api/modules/store`) and says back what they became.

**Turbobook.** The whole input of a story page is its URL:

```
/__storybook/preview/example-button--primary/?args={"label":"Hello"}&globals={"theme":"dark"}
```

To change anything, the manager navigates the frame to the next URL, and marks the navigation as its own. This is all of the way down (`src/shared/navigate.ts`):

```ts
export function showPage(page: Window, url: string, history: 'replace' | 'push' = 'replace') {
  try {
    quiet(page.navigation.navigate(url, { history, info: MARK })); // MARK is { sb: 2 }
  } catch {
    page.location[history === 'push' ? 'assign' : 'replace'](url);
  }
}
```

The story page takes a marked navigation in place (`src/preview/page.ts`), and decides by what changed:

| The next URL has | The page |
| -- | -- |
| Another story | Imports that story and runs it |
| The same story, other args or globals | Renders again. Not a new run: play does not play again |
| The same state | Does nothing |
| (a marked reload) | Runs the story again: "rerun" |

A navigation without the mark is the story's own (a link, a form, `history.pushState`) and stays the browser's.

**Why.**

- **One protocol for every case.** A first load, a switch, a change of args and a rerun are all "go to this URL". When the page cannot take it in place, the browser loads the URL fresh. That fallback is the platform's, not a second code path.
- **The story page does not know its host.** Anything that can open a URL can show a story: the manager's frame, a browser tab, the server's browser, a test runner, a screenshot service.
- **A link is the whole state.** And a static story page still takes args and globals, because its only input is its URL.
- It is not faster than Storybook at switching: both switch inside a live frame (see the top). In place it takes 5 to 10 ms where a fresh page takes 18 to 222 ms, depending on how much is behind the preview file (pull request 10).

**What it costs.**

- **A browser limits navigations**: 200 in 10 seconds per window, in Chrome and WebKit, and it drops the rest without a word. So a frame is navigated at most once every 66 ms. A slider that is dragged moves the story 15 times a second. The control itself stays smooth, because it shows the session's value. How that feels is an [open question](#where-it-stands).
- The manager's own URL has a lower limit in WebKit (100 writes in 10 seconds, then it throws). So it is written 125 ms after the last change.
- Args are in a URL, and a fresh page asks the server for it. Node refuses request headers past 16 KB.
- It needs the Navigation API to switch in place. It ran in Chrome 158 and in Playwright's WebKit 27.2. It did not run in Firefox or in Safari itself. Without it every change is a fresh page: slower, not broken.

### 5. A story page reports facts and streams, to whoever shows it

**Status: built.**

**Storybook today.** The preview emits many kinds of events over the channel, and each addon adds its own. An addon keeps its own state on both sides. Results that outlive a tab go through stores of their own (the status store, the test provider store).

**Turbobook.** A story page says everything with one call, `window.parent.postMessage`, in one shape (`Up` in the contracts):

```json
{ "sb": 2, "doc": "k3f9", "run": 1, "storyId": "example-button--primary", "url": "/__storybook/preview/example-button--primary/",
  "type": "report", "kind": "core/render", "mode": "fact", "scope": "story", "value": { "phase": "rendered", "ms": 12 } }
```

There are three types of message: a `report`, a `propose` (the story asks for other args, other globals or another story), and a `key` (a key press, for the manager's shortcuts).

A report says whether it is a **fact** or a **stream**, so a listener needs no list of kinds:

| | A fact | A stream |
| -- | -- | -- |
| The next one | replaces it | is added to it |
| Examples | `core/render`, `core/prepared`, `core/height`, `core/test`, `a11y/result` | `core/steps`, `actions/calls` |
| Kept by the server | yes, when the server started the run | never |

Any fact may carry `status` and `count`. The sidebar's mark for a story and the number on a panel's tab read those two fields and nothing else of the fact.

An addon defines its own report once, for both of its halves:

```ts
// packages/addon-a11y/src/report.ts
export const a11yResult = defineReport<A11yResult>('a11y/result');
```

**Who hears what.**

- **Framed in the manager**, the parent is the manager. What a tab hears stays in that tab (`src/manager/reports.ts`).
- **Opened as a tab of its own**, `window.parent` is the page itself. So a host that is not the manager listens on the page, and hears exactly what the manager would. The server's browser does that (`plugin/collector.ts`).
- **Only a run the server started itself becomes shared**: a fact that the server keeps and serves to every manager.

**Why.** One small protocol for every host. And a tab never writes to the server, so two tabs cannot disagree about a status.

**What it costs.**

- A value that crosses is JSON. A function, an element or a React element crosses as a marker (`{ "$fn": "onSave" }`), never as itself.
- Nothing limits how large a fact is. Twenty `expect(big).toEqual(big)` made a `core/test` fact of 6 MB (SB-2681).
- A project where nobody runs anything on the server has no shared facts at all. See [12](#12-what-only-a-run-knows-the-servers-own-browser).

<!-- EDITOR DRAW: one story page, three hosts. The same box "story page" with the same arrow "postMessage" going to (a) the manager's frame → stays in the tab, (b) the server's browser → kept by the server per revision → served to every manager, (c) a Vitest test (decided, not built). The point: the page does not know which. CODE: `Up` and `isUp` in src/shared/contracts.ts; post() in src/preview/channel.ts; LISTEN in plugin/collector.ts; receive() in src/manager/reports.ts. -->

### 6. The manager's data is a JSON API, read through a router and a cache

**Status: built.**

**Storybook today.** The manager has a store of its own (`core/src/manager-api`), filled from `index.json` and from channel events. An addon reads it with hooks such as `useStorybookApi`, `useParameter`, `useAddonState` and `useChannel`.

**Turbobook.** Three libraries, each used as it comes, and no layer of our own on top:

- **Hono** for the endpoints. An endpoint is a route, and its path is its address.
- **TanStack Router** for the pages. Used as a library, not as a framework.
- **TanStack Query** for the answers. A loader and a component ask with the same words, so an answer is fetched once.

An endpoint, in an addon's server file:

```ts
// packages/addon-controls/src/api.ts   →   /__storybook/api/controls/<story id>.json
export default createApi().get('/controls/:storyId', everyStory, async (c) => {
  const story = await c.var.sb.story(c.req.param('storyId'));
  if (!story) return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
  const component = story.component && (await c.var.sb.component(story.component));
  const props = component?.props ?? [];
  return c.json({ ...controlsOf(props, story.prepared), props });
});
```

And the panel that reads it:

```tsx
// packages/addon-controls/src/panel.tsx
const controls = (storyId: string) => read(api<typeof server>().controls[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) => context.queryClient.fetchQuery(controls(params.storyId));

export default function ControlsPanel() {
  const { storyId } = useParams();
  const { data } = useSuspenseQuery(controls(storyId)); // typed by the endpoint
  …
}
```

- **Typed from the endpoint to the component.** `api<typeof server>()` is Hono's own client. A wrong address, a wrong parameter or a wrong field does not compile.
- **The same address everywhere.** The dev server answers `api/controls/<id>.json`; a static build has a file there. `curl` and an agent read what the manager reads.
- **An address is a path, never a query.** A file server ignores a query.
- **When something changes**, the server says which answers to ask again (below), and TanStack Query asks for the ones the tab holds.

**The change signal.** While the server makes an answer, it notes which keys the answer was computed from: `index`, `statuses`, `story:<id>`, `component:<file>`. When something behind a key changes, every open manager gets one event:

```json
{ "epoch": "9f3a1c20", "key": "story:example-button--primary", "paths": ["story/example-button--primary", "controls/example-button--primary"] }
```

The manager asks again for the paths it holds. It keeps no record of what depends on what (`plugin/signal.ts`, `src/manager/client.tsx`).

**Why these three.** The product owner asked for an established library from outside over anything made by hand ("liever een goede architectuur van buitenaf"). Six spikes compared the forms:

- React Router as a library has no cache, no preload and reruns its loaders on every change of the query (SB-2649).
- TanStack Start works, but its static build stands on a part its docs call experimental, which failed without a message twice (SB-2652).
- React Server Components would add a second way to get data, because reads by address are needed anyway for a command line and for agents (SB-2643).
- tRPC puts its input in a query, which a file server ignores. ts-rest is archived. oRPC was the runner-up (SB-2652).

**What it costs.**

- TanStack Query is about 14 KB of JavaScript and Hono's client 2 KB (pull request 14).
- An answer is JSON: a date arrives as text.
- The router learns an addon's routes when it runs, so it cannot type their path parameters. They are text.
- **Nothing writes yet.** There is no `POST` endpoint. How a write would work is reasoned, not shown.

### 7. What the manager shows without running a story is declared in Node

**Status: built.** The product owner's formal answer to where toolbar menus are declared is still outstanding; the code is built this way.

**Storybook today.** A project declares toolbar menus in the preview file, as `globalTypes`. The preview file runs in the browser, so the manager learns the menus when the preview has loaded and says so (`SET_GLOBALS`). An addon's toolbar button is a React component that the addon registers in the browser.

**Turbobook.** The server renders the toolbar, and the server cannot run the preview file (one line of browser code in it and it does not load in Node). So the rule is: **what the manager shows without running a story is declared in Node, as data.**

A tool is one shape: something in the toolbar that sets a global.

```ts
// host/vite.config.ts: a project's menu
storybook({
  tools: [{ global: 'theme', title: 'Theme', icon: 'paintbrush', dynamicTitle: true,
            items: [{ value: 'light', title: 'Light', icon: 'sun' }, { value: 'dark', title: 'Dark', icon: 'moon' }] }],
  initialGlobals: { theme: 'light' },
});
```

```ts
// packages/addon-outline/addon.ts: an addon's switch. This is the addon's whole manager half.
export default {
  tools: [{ global: 'outline', title: 'Outline', icon: 'outline' }],
  preview: './src/preview.ts',
} satisfies Addon;
```

```tsx
// host/.storybook/preview.tsx: the story reads the global
decorators: [
  (Story, { globals }) => (
    <div className={`theme theme-${globals.theme}`}>
      <Story />
    </div>
  ),
],
```

The toolbar draws a switch or a menu from the declaration alone, so a tool has no code in the manager. Zoom, grid, background and viewport are built-in tools of the same shape (`plugin/declared.ts`).

**Why.** The toolbar is in the first HTML of every page, also of a docs page and a settings page where no story runs. And one concept covers what were three: a `globalTypes` entry, an addon's toolbar button, and a built-in tool.

**What it costs.**

- A theme switcher is written in two files: its menu in `vite.config.ts`, its decorator in the preview file.
- A tool can only set a global. A toolbar button that does something else is not possible. The contracts declare a `Command` for that; it is not built.
- The contracts and the story page still carry the other source: a story's run reports the preview file's `globalTypes` (`core/project`). Nothing reads it.

### 8. An addon is a manifest and up to three halves

**Status: built, and to be changed.** A second opinion judged the shape as a whole (SB-2680): "mostly right and not ready as a contract". Its changes are queued (SB-2682).

**Storybook today.** An addon has a preset that runs in Node, a manager entry that registers panels and tools in the browser, and preview annotations that its preset adds to every story page (`previewAnnotations`). Its halves talk over the channel with events of their own.

**Turbobook.** An addon is an `addon.ts` that Node reads. It is data, and every part is optional:

```ts
// packages/addon-interactions/addon.ts
export default {
  server: './src/api.ts',
  panels: [{ path: 'interactions', title: 'Interactions', route: './src/panel.tsx', fact: 'core/test' }],
} satisfies Addon;
```

| In the manifest | What it is | Runs in |
| -- | -- | -- |
| `server` | A Hono app: the addon's endpoints | Node |
| `panels`, `pages` | A route module each: a loader and a component | The manager, on the server and in the browser |
| `tools` | Data. The toolbar draws them | nowhere |
| `preview` | Annotations, like a preview file's: decorators, `afterEach`, parameters | The story page |

Two rules for how the halves talk:

- **Down is state.** A panel sets a global, and the story page's half reads it. Nothing sends a half a message.
- **Up is a report.** The story page's half reports a fact, and the panel reads it.

**Nothing is injected into a story page.** The project's preview file imports an addon's half and lists it:

```tsx
// host/.storybook/preview.tsx
import a11y from 'sb-addon-a11y/preview';
import outline from 'sb-addon-outline/preview';

export default definePreview({
  addons: [outline, a11y],
  …
});
```

So a story carries all it needs through the imports of its own file, and it is the same story in any host.

**Why.** Tabs, tools and counts are data, so they are in the first HTML before any addon code has loaded. A tab's count is a field of a fact (`fact: 'core/test'` above), not code. And "state down, reports up" replaces an addon's own events and stores.

**What it costs, and what is wrong with it** (from SB-2680, each one run):

- An addon is named twice: in `vite.config.ts` and in the preview file. The plugin warns when the second is missing.
- An addon has no name and takes no options.
- Conflicts are not caught: two panels with the same path make every story page answer 500.
- "The tab's own report first, else the server's" is written by hand in five panels.
- **The line between core and addon is in the wrong place.** On `main`, Controls, Actions, Interactions and Docs are addons that a project lists. The product owner's position is that they are core, and a second opinion gave the rule: delete the package, and if the core's contracts, types or routes still name it, it is core. By that rule those four are core, grid, background and outline are built-in addons, and Accessibility is a real addon. **Decided, not built.**

### 9. A play function gets its tools from its context

**Status: built.** Repairs after a second opinion are under way (SB-2684).

**Storybook today.** A play function imports `expect`, `userEvent` and `within` from `storybook/test`. Those exports are instrumented: the instrumenter walks an object and monkey-patches its functions, to record each call and to hold it while debugging (`core/src/instrumenter`). While it holds, a patched function returns a promise, so its README asks that every such call is awaited, also where the original is not async.

**Turbobook.** Everything a play function tests with arrives in its context, and belongs to that one run:

```tsx
// host/src/stories/Subscribe.stories.tsx
export const Subscribes = meta.story({
  play: async ({ args, canvas, userEvent, expect, step }) => {
    await step('Fill in the form', async () => {
      await userEvent.type(canvas.getByLabelText('Email'), 'ada@example.com');
      await userEvent.click(canvas.getByRole('button', { name: 'Subscribe' }));
    });
    expect(await canvas.findByRole('status')).toHaveTextContent('on its way to ada@example.com');
    expect(args.onSubscribe).toHaveBeenCalledWith('ada@example.com');
  },
});
```

Nothing is patched. The page hands out the tools, and each stands in front of its library (Testing Library, Vitest's `expect` and spy). A call goes through it and is reported as a step (`src/preview/play.ts`):

```json
{ "id": 3, "parent": 1, "name": "userEvent.type", "args": [{ "$element": "input" }, "ada@example.com"], "status": "running" }
{ "id": 3, "ms": 82, "status": "passed" }
```

**The step debugger is state, not a message.** A global, `pauseAfter`, set for one story, holds the play function after step n. Forward is a higher number. Back is a rerun with a lower number. The story page is never sent a command, so the debugger also works on a static site.

**Why.**

- Nothing is monkey-patched, and a tool belongs to its run. Vitest binds `expect` to a test through its context for the same reason.
- A story without a test loads none of it: 53 KB of JavaScript for a story page against 166 KB for one that plays, and the extra arrives after the story is on the page (pull request 13, before the accessibility addon).
- Back as a rerun needs no snapshots. Playwright and Cypress cannot continue from a snapshot either (SB-2681).

**What it costs.**

- There is no `expect` to import. A helper outside the play function has to be handed the tools.
- Which tools a function takes is read from its source text: `({ mount }) => …`. That is how Vitest and Playwright find fixtures, but the reader here is not strict: a default value with a `}` in it silently loses `mount` (SB-2681).
- `within` is missing, so a dialog in a portal cannot be reached with the tools.
- The hold is a global, and a global is input for the story. So every debugger step renders the story again: 1 render in a plain run, 4 after three steps. Whether the hold should be a field of its own is [open](#where-it-stands).
- The Interactions panel is slow on a long run: 2,201 steps took 53 to 63 s with the panel open and 3.4 s without (SB-2681).

### 10. Docs are rendered by the manager, and every story on them is a frame

**Status: built for generated pages and for pages in Markdown. MDX is in review** (pull request 17).

**Storybook today.** A docs page is rendered inside the preview, with the docs addon's blocks and the MDX runtime in the preview's bundle (`addons/docs`). By default a React story on it is rendered inline, in the same document as the page (`renderers/react/src/entry-preview-docs.ts`).

**Turbobook.** The manager renders the article, from data the server made (`api/docs/<id>.json`). Every story on the page is the story's own page in a frame. No docs code runs in a story page, and no story code runs in the manager.

- The article is in the first HTML.
- A frame loads when it comes near the viewport (`loading="lazy"`).
- A frame gets its height from the fact `core/height`, so nothing moves when the story arrives.
- The frames are a pool: going to another docs page navigates the frames that are there.

On `main` a component gets a generated page (description, first story, props, every story), and a hand-written page is a small subset of Markdown read as data (`*.docs.md`). In review: MDX, split by one rule. Markdown and Storybook's own blocks are rendered by the manager; any other JSX is the author's code, so it becomes an unnamed story in a frame.

**Why.** The product owner decided it: "eigen componenten zitten in de iframe, eigen docs componenten in de manager". It keeps the story page small, and the article is there on the first paint.

**What it costs.**

- A frame per story. Behind a preview file with 300 to 1,000 modules a fresh frame costs 62 to 97 ms in dev, and twenty of them 1.1 to 2.6 s (measured by a reviewer of the design).
- A frame's height is only known once the story has run. Without a run the frame starts at 120 px, and is corrected only while it is still below the viewport (`src/manager/components/story-frame.tsx`).

### 11. A static build is the server frozen as files

**Status: built.** Its size is being worked on (SB-2679).

**Storybook today.** `storybook build` writes one `index.html` for the manager, one `iframe.html` for the preview, `index.json`, and the bundles. Every URL of the manager is that one `index.html` with another `?path=`.

**Turbobook.** The build runs the same server as dev and asks it for everything: every `GET` of the API, and the page of every URL. It writes each answer as a file at its own address.

```
storybook-static/
  story/example-button--primary/controls/index.html     the page for that URL, complete
  story/example-button--primary/actions/index.html      and for every other panel
  docs/example-button--docs/index.html
  api/story/example-button--primary.json                what a navigation fetches
  api/controls/example-button--primary.json
  preview/example-button--primary/index.html            the story page
  preview/example-button--primary/entry.js
  assets/…                                              the manager's scripts, the stories' chunks
```

An endpoint with a parameter says which ids there are, so the build can write them all (`everyStory` in the endpoint above). A build stops when a page could not be rendered completely, and when a page asked for an answer that no file was written for.

**Why.** There is one code path. What a file server serves is what the dev server would have said, so a static site paints as final as dev does, with no server. And a deep link is a file.

**What it costs.** This is the largest known cost of the whole design.

- **Every story times every panel is a page.** This repository: 68 stories, 4 panels, 5 docs pages make 279 pages, 16.6 MB of HTML. The site is 22 MB in 815 files; Storybook's is 8.5 MB in 120 files for the same stories.
- **At 2,000 generated stories: 676 MB in 18,826 files, built in 41.5 s** (pull request 14). One page there is 122 KB of HTML, 16 KB gzip. Why it is that large is being found out (SB-2679).
- Whether the panel should move from the path to the query is [open](#where-it-stands). In the query a site has one page per story, and a deep link to another panel than the first paints the first panel first.
- The build needs Chrome: it runs every story once. Here that is 4.7 s of a 7.4 s build. Without Chrome the build goes on and the pages lack what a run reports.

### 12. What only a run knows: the server's own browser

**Status: built, in doubt.** A second opinion advises taking it out of dev (SB-2676). The product owner has not decided.

**The problem.** The server reads the story index from the story files' text. It cannot read a story's values that way: args that are spread, imported or computed, and the story's height, exist only once the story has run in a browser. But a first paint that is final needs them: the Controls panel shows the values, and a docs page needs the heights.

**Storybook today.** The manager shows what the preview says when it says it. The Controls panel fills in after the story is prepared.

**Turbobook on `main`.** The server has a browser of its own: the Chrome that is installed, driven by Playwright (`plugin/collector.ts`).

- When the dev server is up, it runs **every story once in the background**, four at a time.
- It keeps the facts each run reports, with the story's **revision**: a hash over everything the story's file loads, as Vite compiled it, read from Vite's module graph without running any of it (`plugin/revisions.ts`). A fact of another revision is never served.
- A page that needs a fact the server does not have **waits up to 400 ms** for the run (`COLLECT_WAIT_MS`).
- After a save, the stories that file reaches run again, 5 seconds after the last save.
- The facts are kept in `node_modules/.cache/storybook/reports.json`, so a restart keeps what is still valid.
- Without Chrome the server has no facts. The tab's own story page then fills the panel in after the first paint.

**What it costs** (pull request 9 and SB-2676):

- 2,000 light stories: 26 s in the background on a cold start, 0.9 s on a warm one.
- A save of a file every story uses, such as the preview file: 23 s of four busy Chrome processes and about 1.5 GB of memory.
- A heavy story, with 1,000 modules behind its preview file: the server's run takes 226 ms, the page waits for it, and then the tab runs the same story again.
- With Tailwind, one new class changes the stylesheet, and so the revision of every story.

**The advice against it** (SB-2676), as one rule: **a page load never starts a run and never waits for one.** Outside the tab a story runs only when someone asks for a run: the test widget, watch mode, the command for CI, a static build. The server remembers what those runs reported, and a page uses what is valid. The tab's own story fills the gaps. In a static build nothing changes: every page is final.

It bends the first rule in one named case, and the product owner said he could live with that case: in dev, for a story nobody ran at this revision, the Controls values arrive after the first paint. Measured on the 68 stories here with no server browser: a control changed after the HTML on 46 of them, the last change 90 ms after the navigation started.

### 13. The test runner is Vitest, and it opens the story page

**Status: decided, not built.** The product owner decided that the test runner is Vitest. How far that reaches is being designed (SB-2683).

**Storybook today.** The Vitest addon turns story files into tests. A test runs the story's code itself, with `composeStory`, in Vitest's own browser page (`addons/vitest/src/vitest-plugin/test-utils.ts`). So there are two ways to run a story: the preview, and Vitest.

**What a spike found** (SB-2669). Three forms of Vitest were built next to the server's own browser, over the same 68 stories.

- **The form Storybook uses drifted within the hour.** While the spike ran, `main` gained the accessibility check. That form silently ran none. After its runner was rewritten by hand it still differed in 12 places.
- **A Vitest browser test that opens the story page in a frame and listens**, as the manager does, reported the same facts as the server's browser on all 68 stories, with no change to its code. Its screenshot is the story page itself.
- It costs 20 to 25 ms more per story than Playwright alone. Over 2,000 stories it took 23.9 s, and 13.5 s when stories were switched in place, against 33 s for the server's browser as built.
- Vitest brings what would otherwise be built: coverage, reporters, sharding, watch by module graph, the editor, screenshot assertions.

**The direction.** One way to run a story, which is the story page, and Vitest as one more host of it. Whether the other run-only facts (values, heights) then also come through Vitest, so that the server's own browser can go, is being designed.

**Not checked:** Firefox and WebKit in that form, and one line on the story page that depends on a Vitest-internal global.

### 14. So far there is no open service system

**Status: an observation about what is built, not a decision.** The product owner's instruction was to try without it first; he did not rule it out.

**Storybook today.** The open service system (`core/src/shared/open-service`) defines a service once: state, synchronous queries, async commands, all validated by schema. A service is registered in every runtime. Every runtime holds a replica of the state, and a write reaches the others as a patch over the channel, with one shared order (the server and the manager forward, the preview is a leaf). A static build writes snapshots of the state as files. Toolsets on top are the surface for the command line and for agents.

**Why Turbobook has not needed it.** The product owner's own answer: the server and the manager on one side and the story page on the other are decoupled; the story page never gives the manager information; the server gets it itself, through its own run.

On `main` that is true in a narrower form, and the narrower form is the reason:

- **A story page speaks one small protocol to whoever shows it**, and does not know whether that is the manager, the server's browser or a test. It holds no replica of anything: its input is a URL.
- **What a tab hears stays in that tab.** Only what the server's own run heard becomes shared.
- It is **not** true that the manager does not listen. It does, to its own frame: the Controls panel prefers the tab's own `core/prepared` over the server's, the Interactions panel shows the steps of the run in the canvas as they happen, a story proposes args that way, and key presses in the frame travel up. Whether the manager should listen to its frame at all is open in the design for runs through Vitest (SB-2683).

Three things then make a sync engine unnecessary so far:

1. **One owner per kind of state, the same in dev and in a static build.** So nothing has to be kept in sync. What is read from source and what runs reported: the server. The session: the tab, with the URL as its store. What a story produces: the story page says it, a host hears it. (The research behind this is SB-2635.)
2. **A server exists in every setup, because a static build is that server frozen as files.** The open service system is multi-master because no single runtime exists in every Storybook setup: a static build has no server, a story opened alone has no manager. Here a static build has the server's answers at the same addresses, and a story opened alone needs nothing but its URL.
3. **Nothing writes yet.** There is no command of any kind on `main`.

**What stands in the place of each part.**

| The open service system | Turbobook on `main` |
| -- | -- |
| A query | A `GET` endpoint of a Hono app, read with `read(endpoint)` through TanStack Query |
| A reactive subscription, fed by patches | The change signal names addresses; the cache asks again for the whole answer |
| A static snapshot | The same endpoint, written as a file at its own address by `toSSG` |
| A command | Nothing. It would be a `POST` endpoint, in dev only |
| The preview takes part, with a replica | It takes no part: a URL in, reports out |
| Validation by schema | Types, inferred from the route at compile time. Nothing is checked at run time |
| A catalogue for agents and the command line | The addresses are plain paths that `curl` reads. There is no list of them with descriptions |

**What is shown, and what is not.** It is shown that reading, a first paint, a static build and live updates in dev work without a sync engine, for the features above. It is not shown that Storybook does not need one. These needs have not arrived here, and each would test it:

- **The first write.** Asking for a test run from the UI is the first. Nothing here has had to change the server.
- **A tab telling the server something.** The product owner left that open on purpose.
- **State shared between tabs, or with an agent.** The session lives in one tab. An agent cannot see or set it.
- **Composition across origins.** A story page on another origin gets a fresh page for every change, and an API on another origin was never tried.
- **Run state that changes fast.** Test statuses arriving in a burst would each ask an answer again. Nine such cases were written down with a test each (SB-2635). None has been run.

### 15. What was left out on purpose

**Status: decided.** These are the product owner's: "backward compatibility niet, we willen vooral leren wat de ideale architectuur is".

- **CSF4 only.** `definePreview`, `preview.meta`, `meta.story`. A story object carries what it needs through its own imports, which is what lets a story page be "import one module and run it".
- **Vite only.**
- **React only**, in the prototype. The story page's runtime is split into a part that knows no renderer (`src/preview/csf.ts`) and one for React (`src/preview/react.tsx`). No second renderer was tried.
- **No compatibility** with Storybook's URLs (`?path=`), `index.json`, `iframe.html`, its addon API or its MDX.

## What Storybook could take from this

These follow from what was measured or run here. They are advice from this prototype and its second opinions, not decisions of anyone.

1. **Put the first page in the HTML.** The largest single gain: the story's page is asked for at 12 ms instead of 92 ms, and the sidebar is there at once.
2. **Link the manager as one graph**, so the globals runtime can go and an addon's panel costs a few KB.
3. **Declare tools, tabs and counts as data**, so they are there before any addon code loads.
4. **Typed facts up and globals down**, in place of channel events and a store per addon. Make a tab's count a field of a fact.
5. **Hand a play function its tools**, in place of an instrumenter.
6. **Let a Vitest test open the story page**, in place of composing the story itself.
7. **Decide what is core by the deletion test**, and keep built-in features on the public addon API.

## Where it stands

This is the one section to update when something lands. As of 4 December 2026, `main` at `fe767e5`, sixteen pull requests merged.

**Built on `main`**

| What | Section | Pull request |
| -- | -- | -- |
| A Vite plugin in the app's own dev server | [1](#1-storybook-is-a-vite-plugin-in-the-apps-own-dev-server) | first prototype |
| The manager linked as one graph, with its own React | [2](#2-the-manager-is-linked-as-one-graph-on-the-users-machine) | 6 |
| The complete page from the server | [3](#3-the-server-renders-the-whole-page-for-a-url) | first prototype, 14 |
| Page state as a URL, the frame navigated | [4](#4-page-state-is-a-url-and-the-manager-navigates-the-frame) | 10 |
| Reports by `postMessage`, facts and streams | [5](#5-a-story-page-reports-facts-and-streams-to-whoever-shows-it) | 10, 15 |
| A JSON API on Hono, TanStack Router and Query | [6](#6-the-managers-data-is-a-json-api-read-through-a-router-and-a-cache) | 14 |
| Tools declared in Node that set globals | [7](#7-what-the-manager-shows-without-running-a-story-is-declared-in-node) | 12 |
| The addon manifest and its halves | [8](#8-an-addon-is-a-manifest-and-up-to-three-halves) | 14, 15 |
| Play functions with tools from their context, the step debugger | [9](#9-a-play-function-gets-its-tools-from-its-context) | 13, 16 |
| Docs in the manager: generated, and Markdown | [10](#10-docs-are-rendered-by-the-manager-and-every-story-on-them-is-a-frame) | first prototype |
| A static build as the server frozen | [11](#11-a-static-build-is-the-server-frozen-as-files) | first prototype, 14 |

**Decided, not built**

| What | Where it is |
| -- | -- |
| The test runner is Vitest ([13](#13-the-test-runner-is-vitest-and-it-opens-the-story-page)) | Design: SB-2683 |
| Controls, Actions, Interactions and Docs are core, not addons ([8](#8-an-addon-is-a-manifest-and-up-to-three-halves)) | Queued: SB-2682 |
| The project is called Turbobook, also inside the repository | Design: SB-2685 |

**Built, in doubt**

| What | The doubt |
| -- | -- |
| The server's own browser runs every story in dev, and a page waits for it ([12](#12-what-only-a-run-knows-the-servers-own-browser)) | A second opinion advises: a page load never starts a run and never waits for one (SB-2676). Not decided. |

**Open, with the product owner**

| Question | The two sides |
| -- | -- |
| Does a page load ever start a run? | Yes: the first paint is final in dev too, and every story runs in a background Chrome. No: nothing runs unless asked, and Controls values can arrive after the first paint for a story nobody ran. |
| Is the debugger's hold a global, or a field of its own? | A global: one concept, and the story renders again per step. A field (`?hold=n`): the story is not touched, and a URL carries one more kind of thing. |
| Is an addon's panel in the manager's graph, or in a frame? | The graph: a complete first paint, one stylesheet, panels of a few KB. A frame: isolation, and no tie to the manager's versions. |
| Is the open panel in the URL's path, or in the query? | The path: every deep link is final on a static site, and a site has stories times panels pages. The query: one page per story, and a deep link to another panel paints the first panel first. |
| How does a story at 15 updates a second feel under a dragged control? | To be looked at in the prototype. The other side is a second way down, a message, for fast changes. |
| May a tab ever write to the server? | Nothing needs it yet. A visual test addon that writes statuses from the manager would. |

**Moving now** (others are building these; each will change what is true of `main`)

| Piece | Issue | Changes |
| -- | -- | -- |
| Docs pages in MDX | SB-2668, pull request 17 | [10](#10-docs-are-rendered-by-the-manager-and-every-story-on-them-is-a-frame) |
| The Accessibility panel, statuses in the sidebar | SB-2677, pull request 18 | [5](#5-a-story-page-reports-facts-and-streams-to-whoever-shows-it), [8](#8-an-addon-is-a-manifest-and-up-to-three-halves) |
| A Storybook of the manager's own components | SB-2678 | adds stories; no choice |
| The size of a static build | SB-2679 | [11](#11-a-static-build-is-the-server-frozen-as-files) |
| Repairs to interactions | SB-2684 | [9](#9-a-play-function-gets-its-tools-from-its-context) |
| Every run outside the tab through Vitest (a design) | SB-2683 | [12](#12-what-only-a-run-knows-the-servers-own-browser), [13](#13-the-test-runner-is-vitest-and-it-opens-the-story-page) |
| CI, tooling and the names inside the repository (a design) | SB-2685 | names |

**Where the code and its own documents disagree.** `packages/sb/src/shared/contracts.ts` is meant to type everything that crosses a runtime boundary. It also declares things that are not built, and describes two wrongly:

- Declared, not built: `Addon.commands` and `Command`, `Addon.vite`, `Sb.collect` and `Sb.report`, the plugin options `order`, `brand` and `tags`, `Tool.keys`, the merged `Story.argTypes` (`MergeArgTypes`), inline stories (`INLINE_TAG`), and a fact written by a test run (`by: 'test'`).
- `managerHref` writes the panel as `?panel=`. The router has it in the path: `/story/<id>/<panel>`. No code of the manager calls `managerHref`.
- `Index.entries` is an array there, and a `Map` in the code.

**Not run anywhere:** Firefox, Safari itself, Windows, an addon installed from npm, a real project with heavy stories.

## Run it

Node 24, pnpm, and Chrome installed.

```sh
pnpm install
pnpm dev        # http://localhost:6700/__storybook/   (the example app is at /)
pnpm build      # the static site, into host/storybook-static
pnpm serve      # serves it on http://localhost:6701/ with a plain file server
```

## More

- [docs/development.md](docs/development.md): what is where in the repository, how to check it, how to measure it, and how to compare it with the real Storybook.
- [docs/reference.md](docs/reference.md): how each part works in detail, written by whoever built it: the API's addresses, the story page's lifecycle, the session, the toolbar, play functions, the accessibility check, the Interactions panel.
- [packages/sb/src/shared/contracts.ts](packages/sb/src/shared/contracts.ts): what crosses a runtime boundary, as types. Read it with the list above of where it is ahead of the code.
- [docs/history/](docs/history/): the design document of 4 December and the report of the first prototype. They are kept for their measurements and reasons. They are not kept up to date, and where they differ from this page, this page is right.
