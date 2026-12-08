# <img src="assets/turbobook-mark.svg" width="34" height="34" align="top" alt=""> Turbobook

**Storybook rebuilt from scratch, as a prototype, to learn one thing: how fast could Storybook be if it were built today?** With the current web platform, current libraries, and no backward compatibility.

**Try it: [turbobook.vercel.app](https://turbobook.vercel.app).** A static build on a plain file host, with Turbobook's own UI components as its stories. Open it and click around.

**How fast: a story is painted 81 ms after you open its URL, with nothing cached. Storybook 11.1 (alpha) takes 254 ms** for the same story files on the same machine. Both are static builds; a dev server was not timed.

<!-- The numbers on this page are in four places: the sentence above, the alt text of the picture below, the two tables under "How fast", and MEASURED in docs/diagrams/diagrams.ts (which draws that picture). -->

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/how-fast.dark.svg"><img src="docs/diagrams/how-fast.light.svg" width="400" alt="Opening the URL of one story with nothing cached. Storybook 11.1 requests the story's iframe at 78 ms, paints the manager at 112 ms and has painted the story at 254 ms. Turbobook: 10 ms, 40 ms and 81 ms."></picture>

It is a design exploration by a core Storybook maintainer, not a product and not planned work. Nobody uses it, and it does far less than Storybook: read [what the numbers do not say](#what-the-numbers-do-not-say). React and Vue, Vite and CSF4 (Storybook's newest story format) only: each renderer is a package of its own, `@turbobook/react` and `@turbobook/vue`. Its purpose is to learn something for Storybook: [what Storybook could take from this](#what-storybook-could-take-from-this).

**On this page**

1. [How fast](#how-fast): the numbers, and where it is not faster
2. [What Storybook could take from this](#what-storybook-could-take-from-this)
3. [The architecture](#the-architecture): the parts, and what goes between them
4. [What happens when](#what-happens-when): the data flow, drawn
5. [How it differs from Storybook](#how-it-differs-from-storybook), and what each choice costs
6. [Where it stands](#where-it-stands): built, decided, open
7. [Run it](#run-it)

## How fast

Both columns show **the same story files** (68 small example stories and 5 docs pages), built as a static site, served by the same local file server, loaded in the same Chrome with an empty cache. Storybook is 11.1.0-alpha.0 with its docs and accessibility addons. Each number is the median of 7 loads on an Apple M5 Pro, measured on 4 December 2026 at commit `6b5c727`.

| Opening the URL of one story | Storybook 11.1      | Turbobook             |
| ---------------------------- | ------------------- | --------------------- |
| **Story painted**            | **254 ms**          | **81 ms**             |
| … on a CPU 4 times slower    | 1,072 ms            | 329 ms                |
| … on Fast 4G                 | 2,178 ms            | 549 ms                |
| Manager's first paint        | 112 ms              | 40 ms                 |
| Sidebar rows are in the DOM  | 132 ms              | 10 ms                 |
| Story's iframe is requested  | 78 ms               | 10 ms                 |
| Manager's JavaScript, gzip   | 984 KB, 48 files    | 234 KB, 4 files       |
| Story page's requests, gzip  | 852 KB, 18 requests | 244 KB, 12 requests ¹ |

¹ On both sides about 185 KB of this is axe, the accessibility check, which both fetch after the story has rendered.

**Where it is not faster, or worse:**

|                                      | Storybook 11.1    | Turbobook            |
| ------------------------------------ | ----------------- | -------------------- |
| Switch to another story              | 32 ms             | 32 ms                |
| Static site, these 68 stories        | 7.8 MB, 120 files | 9.2 MB, 544 files ²  |
| Static site, 2,000 generated stories | not measured      | 321 MB, 16,830 files |

² With one page per story, the open panel in the URL's query: the same 68 stories at `0670066`, measured with the first version of that change. With a page per story and panel, at `6b5c727`, it was 20.4 MB in 815 files. At 2,000 stories it was 1.22 GB in 26,829 files on `56818a7` (`tools/results/static-build-size.json`).

A switch is equal because both switch inside a frame that is already there. 32 ms is two screen frames, and this measurement cannot see a smaller difference. The size of a static site is the largest known cost of this design: see [what a static build costs](#10-a-static-build-is-the-server-frozen-as-files).

<details>
<summary><b>How this was measured</b></summary>

- On 4 December 2026, on `main` at `6b5c727`, on an Apple M5 Pro with Chrome 158. The record is [tools/results/readme/2026-12-04.json](tools/results/readme/2026-12-04.json).
- Storybook is built from the same story files (`real/`). Turbobook has seven addons listed, an accessibility check among them.
- Both sites are served by the same plain file server with gzip, over HTTP/1.1. That counts against the side with more files, most of all on the Fast 4G row.
- "Story painted" is one frame after the story's root element got its first child, inside the frame. All times are from the start of the navigation.
- Each number is the median of 7 loads. That was done three times with the two sides taking turns, and the middle one of the three is given.
- Other programs were using the machine. Between the three rounds "story painted" moved by at most 7 ms without a throttle (78 to 85 ms for Turbobook, 251 to 255 ms for Storybook) and by less than 3% under the two throttles. An earlier run the same morning, on a busier machine and an earlier commit, gave 92 ms against 295 ms; it is not in the record.
- "Story painted" differs by a factor of three or more in every condition. The smallest difference in the first table is the manager's first paint: 2.8 times.
- The size of a site is the bytes of its files.
- A switch is a real click on another story's row in the sidebar, until the frame has painted that story: 20 switches, three rounds.
- The 2,000 stories are generated light stories, measured once, in pull request 14, and not again today. Storybook was not built at that size.

</details>

### What the numbers do not say

- **Turbobook does far less.** It has no composition, no theming, no onboarding, no Accessibility panel (the check itself runs), two renderers (React and Vue) and one bundler (Vite). Storybook's numbers carry all of that. How much of the difference is the design and how much is the missing features was not separated.
- **Turbobook's numbers have grown with every feature.** Its first prototype painted a story in 67 ms, with 178 KB of manager JavaScript (measured once, by its builder).
- **The stories are small examples.** No large real project was measured, and each number here was measured on one machine, on one day. A comparison that anyone can repeat with one command is being built.
- **These are static builds.** No dev server was timed against `storybook dev`. And dev has a cost that a static site has not. A page that needs a story nobody has run yet has a headless Chrome of the server open it, and waits for it, up to 400 ms, and the first page after a cold start also waits about a second for that Chrome to come up. It is [decided](#where-it-stands) that this goes: a page will not start a run, or wait for one.
- **Painted is not interactive.** The table says when the story is on the screen, not when the manager's buttons answer.

### Why it is faster

Four things in the design that the numbers above point at. How much each one gives was not measured apart.

1. **The first HTML is the complete page.** The sidebar, the toolbar, the panel with its values and the iframe of the story are in it, also with JavaScript switched off. So the browser requests the story's iframe at once. In Storybook the manager's JavaScript has to load and run before there is an iframe.
2. **The page names everything it needs.** The scripts, the stylesheet, the fonts and one data file (the sidebar's full list) are named in the head, so the browser fetches them all at once. No script has to run to find the next request.
3. **The manager is one build.** The core, every addon's panel and the UI library are bundled together. What nobody imports is not there.
4. **A story page loads what its story uses.** A story without a play function loads no assertion library and no Testing Library.

The section [you open a URL](#you-open-a-url) draws the first two, for Storybook and for Turbobook.

## What Storybook could take from this

Turbobook exists to learn this. It is advice that follows from what was built and measured here. Nobody has decided any of it, and each item has the cost that its section names.

1. **Put the first page in the HTML**, so the story's iframe is requested at once and the sidebar is there at the first paint. It costs: the server has to know everything a first paint shows. → [The server renders the complete page](#3-the-server-renders-the-complete-page-for-a-url)
2. **Build the manager as one bundle, on the user's machine**, so `__REACT__` and the other globals can go, and an addon's panel costs what it imports. It costs: that build at every start, and an answer to what an addon on npm ships, which this prototype does not have. → [The manager is one build](#2-the-manager-is-one-build-on-the-users-machine)
3. **Declare everything with real imports**, an addon as an imported call as CSF4 and Vite do, so a wrong name fails where it is written, and link its manager entry into the one manager build, so its tabs and tools are in the first HTML. It costs: an addon names the files of its other runtimes by address, and a project's own toolbar menus must be literals. → [An addon is three halves, declared with imports](#7-an-addon-is-three-halves-declared-with-imports)
4. **Hand a play function all of its tools in its context**, `expect` too, so no test library has to be patched in place. `turbobook/test` exports the same tools for a play function written for Storybook: it points at the ones of the run under way. It costs: an imported tool works only while a play function or an `afterEach` runs. → [A play function gets its tools from its context](#8-a-play-function-gets-its-tools-from-its-context)
5. **Let a story run itself, and let the story page and a test call that same run**: CSF4's `story.run()`, so there is one way to run a story, and every run outside the tab is a Vitest test. It costs: outside the tab a story runs in Vitest's own page and not in its story page, and the stories of one file share that page. → [Two callers of one run](#two-callers-of-one-run)

## The architecture

**Three runtimes, and every kind of state has one owner.** So there is no engine that keeps copies of state in sync. How far that holds is under [why there is no shared store](#why-there-is-no-shared-store).

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/architecture.dark.svg"><img src="docs/diagrams/architecture.light.svg" width="400" alt="Three runtimes: the server, the manager and the story page. Wire 1: the server answers the manager over HTTP. Wire 2: a host navigates a story page to a URL. Wire 3: the story page sends messages to its host. The manager's frame keeps what it hears in the tab. Outside a tab, a Vitest test runs the same story by calling the story's own run, in Vitest's page, and the server keeps what that run said."></picture>

An arrow shows where data goes. Two words first:

- A **run** is one go of a story, from loading it to the end of its play function. Showing the same story again with other args is not a new run: the play function does not play again.
- A **host** is whoever opened a story page and listens to it: the manager, which shows the story page in a frame. Outside a tab a story runs in a Vitest test, which calls the same run in Vitest's own page ([two callers of one run](#two-callers-of-one-run)). Vitest is not a fourth runtime.

The three runtimes:

- **The server** owns what it reads from source (the story index, the components' props) and the results of runs.
- **The manager** owns the session of one tab: which story, its args, the globals. It keeps the session in the tab's memory and writes it to its own URL, so a link is the whole state.
- **The story page** is what Storybook calls the preview (`iframe.html`). It owns nothing that outlives it. Its whole input is its URL.

A static build is the server frozen as files. It is not a fourth runtime.

### Three wires

**Wire 1. Server → manager: answers over HTTP.** The complete HTML page for a URL, and JSON answers at addresses such as `/__turbobook/api/story/<id>.json`. In dev the server also tells an open manager which of those addresses to ask again after a change, with server-sent events. A static build has the same pages and answers as files at the same addresses.

**Wire 2. Host → story page: a navigation.** The URL is the whole state, and no message ever goes down. The page does not load again for this: it intercepts the navigation and stays the same document ([how](#4-page-state-is-a-url-and-the-manager-navigates-the-frame)).

```
/__turbobook/preview/<story id>/
    ?args={"label":"Hello"}
    &globals={"theme":"dark"}
```

**Wire 3. Story page → its host: messages.** With `postMessage`, in one shape. A message is a **report** (what this run found), a **link** (the story asks to show another story: `showStory`) or a **key press** (for the manager's shortcuts).

```json
{
  "turbobook": 2,
  "doc": "k3f9",
  "run": 1,
  "storyId": "button--primary",
  "url": "/__turbobook/…",
  "type": "report",
  "kind": "core/render",
  "mode": "fact",
  "scope": "story",
  "value": {
    "phase": "rendered"
  }
}
```

- `turbobook: 2` marks the message as Turbobook's.
- `doc` and `run` say which page load and which run it is from, so a host keeps only the newest.
- `mode` says what kind of report it is. A **fact** replaces the one before it. A **stream** is added to.
- `scope` says whether it is about this story or about the whole project.

One thing is not counted as a wire, because it carries code and no state: a story page loads its own HTML and modules from the same dev server, compiled by the app's own Vite, and in dev it gets Vite's hot updates.

### Two callers of one run

**A story runs itself.** CSF4 gives a story object `run()`, and here it is the one place that knows the order of a run: the loaders, the `beforeEach` hooks, the story shown, its play function, the `afterEach` hooks (an addon's check is one), and what each of those reports. It knows no renderer: what React adds is `render`. Two things call it, and nothing else runs a story:

- **the story page**, in a tab, alone or in the manager's frame. What the frame hears stays in that tab, and is about the page on the screen.
- **a Vitest test**, in Vitest's own page. Under Vitest a story file is a test file: the plugin adds one test per story, which calls `run` and keeps what the run said in the test's `meta`. What such a run said is what the server knows about the project.

Storybook has the order of a run twice, in `StoryRender` for its preview and in `runStory` of its portable stories for its Vitest addon, whose own comment says it should become one. Here it is one.

**Why runs outside the tab at all?** The server reads story files as text. Some of what the first HTML shows cannot be read that way: args that are spread, imported or computed, and how tall a story is (a docs page needs that). Only a run knows those. So something has to run stories outside the tab and keep the results.

**Who asks.** A run outside the tab happens when someone asks for one, and never because a page was opened: `vitest` on a command line or in an editor, the test widget at the foot of the sidebar, watch mode, an agent at the same addresses, and the static build, which asks for every story. The dev server and the build start Vitest in a process of their own, with the project's own Vite config and mode, keep it between runs, and stop it after a minute without one. The price for a static build: it runs its stories as Vite serves them in development, compiled in the build's mode, and not the bundled files it writes, so a chunk that is missing from the bundle, or CSS in another order, is not caught by the build. A story nobody ran yet is shown with what its tab finds: the Controls values arrive after the first paint, and a docs frame whose height nobody knows grows once.

### Why there is no shared store

In Storybook the same state lives in more than one runtime. The preview owns the args and globals, and the manager mirrors them through channel events such as `STORY_ARGS_UPDATED`, `SET_GLOBALS` and `STORY_PREPARED`. For state that more than one runtime changes, Storybook has its universal store (a leader, and followers that mirror its state) and its open service system (`core/src/shared/open-service`), where every runtime holds a **replica** and a write reaches the others as a patch.

Here every kind of state has one owner and nothing is mirrored, so there is nothing to sync. That claim has limits:

- **It is shown for reading only:** a first paint, a static build, and live updates in dev. Three writes exist: the test widget asks the server for a run of stories, to stop it, and for watch mode. They ask for work, and write no state a tab owns: what a run found is what Vitest heard. Saving a story from Controls would be the first write of state.
- **The manager does listen to its frame.** Controls shows the values the story on screen really has, the Interactions panel shows the steps as they happen, and shortcuts work while the focus is in the story. Where the server and the tab both know a thing, a panel takes the tab's. That rule is written by hand in five places.
- **The manager keeps a cache of the server's answers**, and the server tells it which to ask again. That is a cache of what was read, not a second owner.
- The open service system is not ruled out. This prototype set out to try without it first.

## What happens when

Four moments, over the same three runtimes. In these pictures an arrow starts at whoever acts, and a dashed arrow is a message.

### You open a URL

<p>
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/open-url-storybook.dark.svg"><img src="docs/diagrams/open-url-storybook.light.svg" width="400" alt="Opening a story URL in Storybook today: an empty page, then the manager's JavaScript, then the preview frame and the index, then the preview's JavaScript, the index once more and the story. The frame and the story are only found by running JavaScript."></picture>
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/open-url-turbobook.dark.svg"><img src="docs/diagrams/open-url-turbobook.light.svg" width="400" alt="Opening a story URL in Turbobook: the server sends the complete page, the browser fetches everything the page names in one wave, and the story page loads in that same wave."></picture>
</p>

The data that the server used to render the page travels inside the page, so the browser fetches none of it again.

### You click another story

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/switch-story.dark.svg"><img src="docs/diagrams/switch-story.light.svg" width="400" alt="Switching a story: the manager navigates the frame it already has, the story page intercepts the navigation, imports the next story and runs it."></picture>

This is where Turbobook is not faster: Storybook also switches inside a live frame.

### You change a control

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/change-control.dark.svg"><img src="docs/diagrams/change-control.light.svg" width="400" alt="Changing a control: the session in the tab changes at once, the frame is navigated to the next URL at most once per 66 milliseconds, the story renders again, and the manager's own URL follows."></picture>

A toolbar menu takes the same path: choosing "Dark" sets the global `theme`, and the frame is navigated to `…/?globals={"theme":"dark"}`.

### You edit a story's code

How a story is drawn stands with the story, always: its JSX, or its render function when the story takes its args. Nothing else of the story is there, not its args and not its play function. It stands in two places: on a docs page under the story, and on the story's own page in the first panel, between what the story's file says of it (the comment above it) and its controls. It is an editor, and the story follows what is typed. What was typed is the tab's: every place that shows the story draws it, and every place that shows its code says it, until Reset (in the panel that is the Reset of the controls: the story as its file has it, code and args). It works the same in dev and in a static build, because no server takes part once the page is there.

- **The server writes the code, and nothing runs for it.** It asks Storybook's own story docs, the service that gives Storybook's docs pages their snippets (`@storybook/react`), which reads the story file and writes the story's args into the JSX. Turbobook shows the expression of that snippet, without the declaration around it, laid out by a formatter (Oxfmt, with the project's own settings: `turbobook({ format })`) 80 columns wide, and once more 40 wide. Both are in the page, and the width of the place says which is shown: a phone gets code it can read without scrolling sideways, on its first paint.
- **The manager compiles what is typed** (Sucrase, loaded at the first key) to one expression: types out, JSX to calls of a name the page gives. Code that does not compile is said under the editor and is never sent, and the story stays as it was.
- **The compiled render goes down as the args do.** It is held in the session, as a story's args are, and the manager navigates every frame of the story to `…/?code=<the compiled render>`. It is in no URL of the manager: a link to the story is the story of its file.
- **The story page has no compiler, and runs it with the names the story's file has.** The plugin adds `__turbobookEdit` to a story file's module: a function that gives every name the file has at its top, what it imports and what it declares. The page makes the compiled expression a function of those names, and of one more for its JSX, which is the renderer's own (React's `createElement`, on the page already); it calls that with their values and extends the story with the render that gives, as a story file would (`Primary.extend({ render })`). Nothing is imported or resolved for it. So an edited story has the very bindings the story already runs with: the same React, the same preview file, the same component, and its own play function.
- **Code in a URL runs only when the page's host says the same.** The manager writes the code it sends on the frame it sends it to, where only a page of its own origin can write, and the story page runs the code of its URL when the two are equal. A link someone made up has no such host: opened in a tab of its own, framed by another site, or put into the manager's frame from outside, it shows the story of its file and runs nothing.

The editor offers what the code can name while someone types: after `<` the components the story's file imports from the project, inside a tag the props of its component, and between the quotes of a prop the values its type lists. It is what the server knows of the file and of the components' types, one answer per story (`tags/<story id>`), so it is the same in a static build, and no type checker runs in the browser.

It costs: an edit can use the names the story's file has, and nothing else; and the editor (137 kB gzip, and the compiler, 44 kB, at the first key) is loaded once a story's code comes near, on a docs page and in the first panel, where before nothing was. A story page that nobody edits loads the same files as before, and a build writes no file more per story.

### You save a file, in dev

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/save-file.dark.svg"><img src="docs/diagrams/save-file.light.svg" width="400" alt="Saving a file in dev: Vite updates the story page in place, the server learns from Vite's module graph which stories load the file, and tells every open manager which answers to ask again."></picture>

A change to the manager's own source, or to an addon's panel, builds the manager again (about 0.2 s) and reloads the page.

## How it differs from Storybook

Ten choices. For each: what Storybook does today (checked in its source, shortly after 11.1.0-alpha.0), what Turbobook does, and what that costs.

### 1. A Vite plugin in the app's own dev server

**Storybook today.** `storybook dev` starts a server of its own. That server starts Vite for the preview, with a config that Storybook derives from the app's. There is a second builder for webpack.

**Turbobook.** A plugin in the app's own `vite.config.ts`. `vite` then serves the app at `/` and Turbobook at `/__turbobook/`. A story page is the app's code, so the app's own Vite compiles it, with its plugins, its aliases and its hot updates.

```ts
// host/vite.config.ts
// (host/ is the repository's one project: its own examples,
// and the stories of the manager's own parts)
export default defineConfig({
  plugins: [
    react(),
    turbobook({
      // In this order in the sidebar
      stories: [
        '../packages/turbobook/src/manager/components/ui/*.stories.tsx',
        '../packages/*/src/**/*.stories.tsx',
        'src/**/*.stories.tsx',
        'src/**/*.mdx',
      ],
      // Each addon is an imported call, and its preview entry is listed in the preview file too
      addons: [a11y(), outline(), file()],
    }),
  ],
});
```

The renderer is not named here: the project's preview file imports `definePreview` from it, and the plugin follows that import to the renderer's half for Node, which reads a component's props. A Vue project writes:

```ts
// .turbobook/preview.ts
import { definePreview } from '@turbobook/vue';
export default definePreview({ decorators: [(Story) => h('div', { class: 'theme' }, h(Story))] });

// src/Button.stories.ts
import Button from './Button.vue';
const meta = preview.meta({ component: Button });
export const Primary = meta.story({ args: { primary: true, label: 'Button', onClick: fn() } });
```

A renderer adds how a story is shown (`render`, `renderToCanvas`, Storybook's names) and what a component's props are; the run of a story exists once, in the core. The order of the `stories` patterns is the order of the sidebar's sections. A project can have more than one preview file: a story file imports its own, and a story page holds the stories of one preview file, so a story of another one gets a fresh page. This repository uses that for its two kinds of story: the example app's, and the manager's own parts with the manager's stylesheet.

**It costs.**

- Vite only. Webpack users are dropped.
- The repository's app is on React 19 because the manager's parts are stories in it. A story page renders with the project's own React or Vue, whatever the manager's is: `examples/react-18` shows the host's stories with React 18, and `examples/vue` the same stories written for Vue.

### 2. The manager is one build, on the user's machine

**Storybook today.** The manager is built before it is published. On the user's machine each addon's manager entry is bundled into a file of its own. Its imports of React and of Storybook's API are replaced by globals such as `__REACT__` and `__STORYBOOK_API__`, and it registers its panels at run time.

**Turbobook.** When the dev server or a build starts, the core, every addon's panels and the project's `.turbobook/manager.*` go through one Vite build. So there is one React, one UI library and one stylesheet, and the server can render an addon's panel into the first HTML. A panel is a React component that imports what it needs from `turbobook/manager`, like any module.

**It costs.**

- A build on the user's machine: about 0.2 s, at start and after every change to an addon's source.
- As in Storybook, a third party's panel runs inside the manager, with the manager's React. It is not isolated, and here it is also tied to the manager's build.

**Not solved yet.**

- The manager has no hot module replacement: after that build the page reloads.
- The dev server's memory grows with every such build, to about 2 GB after 200 saves.
- Only local addons are tried: packages of this workspace, and a folder outside the project. Turbobook is not on npm, and its packages export TypeScript, which Node does not run inside `node_modules`.

### 3. The server renders the complete page for a URL

**Storybook today.** Every URL gets the same HTML: an empty `<div id="root">` and scripts. The manager renders in the browser. The Controls panel has the story's values once the preview says the story is prepared (`STORY_PREPARED`).

**Turbobook.** The server renders the complete page for each URL, as drawn under [you open a URL](#you-open-a-url). It is why the story's iframe is requested so early.

**It costs.**

- **The server has to know everything a first paint shows.** That one demand is behind three other choices: toolbar and tabs come from the manager's own build, and a project's toolbar menus are read from source ([7](#7-an-addon-is-three-halves-declared-with-imports)), a static site has a page per URL ([10](#10-a-static-build-is-the-server-frozen-as-files)), and stories are run outside the tab ([two callers of one run](#two-callers-of-one-run)).
- Every panel has to render on the server too, also an addon's.
- A page is larger than a shell: the HTML of one story's page is 69 KB, 12 KB gzip.
- On a static site, a link that carries args, globals or a panel other than the first paints the story's own values and the first panel first. A file server ignores the query, so the page applies it once its JavaScript runs. A dev server renders the whole URL.

### 4. Page state is a URL, and the manager navigates the frame

**Storybook today.** The manager and the preview talk over a channel. The manager sends events down: `SET_CURRENT_STORY`, `UPDATE_STORY_ARGS`, `UPDATE_GLOBALS`. The preview holds the args and globals in stores of its own, and says back what they became.

**Turbobook.** To change anything, a host navigates the story page to the next URL, with the Navigation API, and marks the navigation as its own:

```ts
// packages/turbobook/src/
//   shared/navigate.ts
const MARK = { turbobook: 2 };
…
page.navigation.navigate(url, {
  history,
  info: MARK,
})
```

The story page intercepts a marked navigation and decides by what changed:

- **Another story:** it imports that story and runs it.
- **The same story, other args or globals:** it renders again. It does not run again.

When a page cannot intercept, the browser loads the URL as a fresh page. So a first load, a switch and a change of args are one protocol, a link is the whole state, and anything that can open a URL can show a story.

**The page writes nothing back.** Args and globals have one writer, the manager: its URL, Controls and the toolbar. A story cannot change its own args or the globals: Storybook's `updateArgs` and `updateGlobals`, and the preview API's `useArgs`, have no counterpart. A story of a controlled component keeps its own state, as a user of the component would (`useState` seeded from the arg). A story that needs a global says so (`globals: { theme: 'dark' }`), and a person picks another in the toolbar. What is lost: Controls does not follow what a click inside the story changed. The one thing a page asks of its host is to show another story (`showStory`).

**It costs.**

- **A browser limits navigations:** 200 in 10 seconds per window in Chrome and WebKit, and it drops the rest without a word. So a frame is navigated at most once per 66 ms: a story follows a dragged slider 15 times a second. The control itself stays smooth.
- Args are in a URL, and Node refuses request headers past 16 KB.
- Switching in place needs the Navigation API. It ran in Chrome 158 and in Playwright's WebKit 27.2. Firefox and Safari itself were not tried. Without it every change is a fresh page: slower, not broken.
- It is not faster than Storybook at switching.

### 5. A story page says everything in one shape

**Storybook today.** The preview emits many kinds of events over the channel, and each addon adds its own. An addon often keeps state of its own, in the manager, in the preview, or in both. Results that outlive a tab go through stores of their own (the status store, the test provider store).

**Turbobook.** One shape of message: [wire 3](#three-wires). A report says itself whether it is a fact or a stream, so a host needs no list of kinds:

- **Facts:** how the render ended, the story's args, the result of its test.
- **Streams:** the steps of a play function, the calls of an action.

An addon defines its report once, for its panel and for its part on the story page:

```ts
// packages/addon-a11y/src/
//   report.ts
export const a11yResult = defineReport<A11yResult>('a11y/result');
```

<details>
<summary>What one run reports, in order</summary>

1. `core/render`, a fact: `loading`
2. `core/prepared`, a fact: the story's real args, argTypes and parameters
3. `core/render` again: `rendered`
4. `core/height`, a fact: how tall the story is
5. `core/steps`, a stream: each step of the play function, as it happens
6. `core/test`, a fact: the summary of the story's test
7. `a11y/result`, a fact: what an addon found, here the accessibility check
8. `core/render` a last time: `played` or `failed`

</details>

**It costs.**

- A function or an element crosses as a marker (`{ "$fn": "onSave" }`), never as itself.

**Not solved yet.**

- Nothing limits how large a fact is. In a review of the design, twenty `expect(big).toEqual(big)` made one fact of 6 MB.

### 6. The manager's data is a JSON API

**Storybook today.** The manager has a store of its own, filled from `index.json` and from channel events. An addon reads it with hooks such as `useStorybookApi`, `useParameter`, `useAddonState` and `useChannel`.

**Turbobook.** Three libraries from npm, each used as it comes: **Hono** for the endpoints, **TanStack Router** for the pages, **TanStack Query** to fetch and keep the answers. An addon adds an endpoint as a route:

```ts
// packages/turbobook/src/
//   addons/controls/api.ts
createApi().get(
  '/controls/:storyId',
  // a static build writes this
  // answer for every story
  everyStory,
  async (c) => { … },
);
```

Its address is `api/controls/<story id>.json`. The dev server answers there, and a static build has a file there, so `curl` and an agent read what the manager reads. The panel reads it through Hono's typed client, so a wrong address or field does not compile:

```tsx
// packages/turbobook/src/
//   addons/controls/panel.tsx
const { data } = useSuspenseQuery(controls(storyId));
```

**For agents and programs** it is the same API. `turbobook component/example-button` on a command line prints the answer at that address as text written for a reader (every address also answers at `.md`), and `connect()` of `turbobook/node` is the typed client the manager uses. With a dev server running they ask it over HTTP; without one they start the project's own Vite in their own process, without a port or a manager (0.4 s); against a static build they read its files. A route with a summary (`describeRoute`) is a tool in the catalog, `openapi.json`, so an addon that adds an address has added a tool for both. Storybook's `storybook tools` loads the project's config and presets in the caller and joins the running Storybook's synced services over a WebSocket, and reads no static build. See [the reference](docs/reference.md#the-command-line-and-the-node-sdk).

**It costs.**

- **Writes are few.** A run of stories, its stop and watch mode, for the test widget and the command line. Nothing else writes.
- TanStack Query and its link to the router are about 14 KB of JavaScript, and Hono's client 2 KB.

### 7. An addon is three halves, declared with imports

**Storybook today.** A project lists its addons as strings in `.storybook/main.ts`, and each addon has a preset, a manager entry and a preview entry, found by convention. The manager entry registers panels and toolbar buttons with code that runs in the browser. A project declares toolbar menus in the preview file, as `globalTypes`, which the manager learns once the preview has loaded (`SET_GLOBALS`).

**Turbobook.** Everything is declared with real imports, the way CSF4 does: a wrong name fails where it is written, and go-to-definition and a rename work. An addon lives in up to three runtimes, so it has up to three halves, and none imports another runtime's code:

```ts
// packages/addon-a11y/addon.ts: Node. A function, as a Vite plugin is. Types only.
export default function a11y(): Addon {
  return {
    name: 'a11y',
    manager: new URL('./src/manager.tsx', import.meta.url),
    api: new URL('./src/api.ts', import.meta.url),
    preview: new URL('./src/preview.ts', import.meta.url),
  };
}

// packages/addon-a11y/src/manager.tsx: the manager's graph
export default defineManagerAddon({
  panels: [
    { name: 'accessibility', title: 'Accessibility', component: Panel, loader, fact: a11yResult },
  ],
});

// packages/addon-a11y/src/preview.ts: the story page
export default () => definePreviewAddon<A11yTypes>({ afterEach });
```

A project lists it in two places: `turbobook({ addons: [a11y()] })` in `vite.config.ts`, and `definePreview({ addons: [a11y()] })` in its preview file, which then checks `parameters.a11y`. The plugin links every addon's manager entry into the one manager build, so the tabs and the tools are in the first HTML. The endpoints run in Node. A project's own toolbar menus stay CSF's `globalTypes` and `initialGlobals` in its preview file, which the server reads as text without running it.

**It costs.**

- An addon names the files of its other runtimes by address (`new URL(…, import.meta.url)`): no import can stand there, because Node must not load a panel. A file that is not there stops the server, naming the addon. Astro, Nuxt and Vitest's browser providers do the same.
- A project's own toolbar menus are literals, and so are the `backgrounds` and `viewport` of a project's, a component's and a story's `parameters`. One that is not is said in the toolbar, with its line, and is not shown.
- An addon is listed twice: in `vite.config.ts`, and in the preview file for its part on the story page. Nothing is injected into a story page.
- A change to an addon's Node file needs the dev server to start again, as for a Vite plugin. Its manager entry and its endpoints are loaded again on save.

A tool in a manager entry is data, a switch or a menu that sets one value, or code, a component that draws itself in the toolbar, as in Storybook. The core's background and viewport are code: what they offer is the open story's parameters.

### 8. A play function gets its tools from its context

**Storybook today.** A play function gets `canvas` and `userEvent` in its context, and imports `expect` from `storybook/test`. The instrumenter records each call, and can pause it while debugging. For that it hands out wrapped copies of `canvas` and `userEvent`, and patches `expect` in place.

**Turbobook.** Everything a play function tests with arrives in its context and belongs to that one run, `expect` too. So no test library is patched: the page hands out tools that stand in front of the test libraries, and each call through one is reported as a step. A story without a play function loads none of it.

A play function written for Storybook imports its tools, and moves over by changing that import to `turbobook/test`: `expect`, `userEvent`, `within`, `screen`, `waitFor`, `spyOn` and `fn`. Each but `fn` is an export that the run sets to its own tool while its play function and its `afterEach` hooks run (an ES module's binding changes, and every importer sees the change). So an imported tool is the same object as the context's, and `within(canvasElement)` is `canvas`.

```tsx
// host/src/stories/
//   Subscribe.stories.tsx
// (shortened)
export const Subscribes =
  meta.story({
    play: async ({
      args, canvas, userEvent,
      expect, step,
    }) => {
      await step(
        'Fill in the form',
        …,
      );
      …
    },
  });
```

The step debugger is state, not a message: a global says after which step the play function pauses. Forward is a higher number, back is a rerun with a lower one. No command is sent to the story page.

**It costs.**

- An imported tool works only while a play function or an `afterEach` runs, and says so when it is called at another time: a story that uses `spyOn` in a `beforeEach`, as Storybook allows, does not move over by its import alone. When a run takes the place of one whose play function is still going, what that play function imports from then on is the new run's: its own context's tools stop at their next step, the imported ones do not.
- Every debugger step renders the story again, because a global is input for the story. It is [decided](#where-it-stands) that the pause stops being a global.

**Not solved yet.**

- The Interactions panel is slow on a long run: in a review of the design, 2,201 steps took 53 to 63 s with the panel open, and 3.4 s without.

### 9. Docs are rendered by the manager

**Storybook today.** A docs page is rendered inside the preview, with the docs blocks and the MDX runtime in the preview's bundle. By default a React story on it is rendered inline, in the same document as the page.

**Turbobook.** The manager renders the article, so it is in the first HTML. Every story on the page is that story's own page in a frame, loaded when it comes near the viewport. A docs page is an MDX file, as in Storybook, split by one rule: where an element is drawn is read off its import. Markdown and Storybook's blocks go to the manager as data. A docs component that the project's manager file exports is drawn by the manager, with its props as data and what it holds as more of the page. Any other JSX is the author's app code, so it runs on a story page, in a frame. No docs code runs in a story page, and nothing of the MDX file runs in the manager. Code is coloured on the server, by Shiki, in the colours of react.dev's examples. How a story is drawn stands under it and can be edited there: see [you edit a story's code](#you-edit-a-storys-code).

**It costs.**

- A frame per story. In a project whose preview file pulls in 300 to 1,000 modules, a fresh frame costs 62 to 97 ms in dev, and twenty of them 1.1 to 2.6 s (measured once, in a review of the design).
- A frame's height is only known once the story has run.
- A docs block cannot stand inside the author's app JSX, nor the other way round, and a block's props are literals and imports. A docs component's props are literals. Storybook's MDX allows all of it, because it runs the whole page in the preview.

**Not built:** `Unstyled` and the blocks for design tokens, and an addon's own docs components (they come with the addon contract).

### 10. A static build is the server frozen as files

**Storybook today.** `storybook build` writes one `index.html` for the manager, one `iframe.html` for the preview, `index.json`, the bundles, and in 11.1 also JSON answers of its services (`services/`). Every URL of the manager is that one `index.html` with another `?path=`.

**Turbobook.** `vite build --mode turbobook` runs every story once in a headless Chrome, then asks the same server as dev for everything and writes each answer as a file at its own address. So there is one code path, a static site paints as complete as dev does, and a plain file server is all it needs:

```
# a complete page per story and per docs page,
# and one for every other address
story/<id>/index.html
docs/<id>/index.html
404.html

# an answer per address
api/story/<id>.json
api/controls/<id>.json
api/sidebar.json

# the story pages, the scripts
preview/<id>/index.html
preview/<id>/entry.js
assets/…
```

**It costs. This is the largest known cost of the whole design.**

- **Every story and every docs page is a complete page.** At 2,000 generated stories a page is 133 KB, 16 KB gzip, and the site is 321 MB in 16,830 files, built in 23 s. Half of a page is the sidebar: its rows, and the same rows once more as the data the page comes to life with. Until the open panel moved from the path to the query, every story was a page per panel: with five panels that was 1.22 GB in 26,829 files, built in 71 s (`tools/results/static-build-size.json`).
- **A static site applies its query when the page comes to life**, because a file server cannot read one. A link to a panel that is not the first one shows the first one until then: the panel is shown after 87 ms instead of with the first paint at 44 ms, and the story is painted 7 ms later (100 ms instead of 93 ms; 48 ms later on a CPU 4 times slower), because the panel is drawn while the story's page runs. A dev server renders the panel the URL names. A link without a query, the usual one, is as fast as before.
- The build runs every story once. At the commit that was measured that was 4.2 s of a build of 5.7 s, in the server's own Chrome. Through Vitest, which took its place, a build of 248 stories runs them in 7.0 s of 11.7 s, where the server's Chrome took 10.1 s of 16.9 s on the same machine and day (`tools/results/vitest-build.json`). Without Vitest or a browser the build fails and says why, unless the project sets `run: false`: then it is built without what stories report.

An address that is not there keeps the shell: the build writes `404.html`, the manager with "There is no such page", which a static host serves for any address it has no file for.

### Left out on purpose

- **CSF4 only**, Storybook's newest story format: `definePreview`, `preview.meta`, `meta.story`. A story is its annotations, `meta.story({ args: { primary: true } })`, or its render alone, `meta.story(() => <Button primary />)`: CSF4's short form, which is `meta.story({ render })` to everything that reads a story.
- **`subcomponents` is a tree of JSX.** A meta says how its component is put together of others as the JSX of one that has all its parts, read as a pattern: elements next to each other are each there once, `<Many>` once or more, `<OneOf>` one of what it holds, `<Optional>` there or not. The controls of an element of a story's code offer what that says it can hold: one more, one out, another in its place ([reference](docs/reference.md#controls)).
- **Vite only.**
- **Two renderers**, React and Vue: each a package of its own (`@turbobook/react`, `@turbobook/vue`) that the preview file imports `definePreview` from. The manager is React in every project, so a project's own docs components are React in a Vue project too.
- **No compatibility** with Storybook's URLs (`?path=`), its `index.json`, its `iframe.html` or its addon API.

## Where it stands

As of 4 December 2026.

**Built, on `main`.** Everything in the ten choices above, except what they mark as not built or not solved. Every run outside the tab is a Vitest test that calls the story's own run, with pictures of every story kept on CI's Linux. An accessibility check runs on the story page, and its panel lists what it found. The sidebar shows how each story's last run went, and its test widget asks for a run of every story, a component or one story, with watch mode. A command line and a Node SDK give agents and programs the same data, with a dev server running or without one.

**Decided, not built.** Decided on 4 December 2026, on a review of the design, and can still be reversed.

- **The step debugger's pause becomes a parameter of the story page of its own**, not a global, so a step no longer renders the story again.

**Open.**

- **May a tab ever write to the server?** Nothing has needed it yet. Saving a story from Controls will.
- **What does an addon from npm ship?** Only addons inside this repository were tried.
- **Is a shared store needed after all?** See [why there is no shared store](#why-there-is-no-shared-store).

**Not run anywhere:** Firefox, Safari itself, Windows, an addon installed from npm, a large real project.

## Run it

pnpm, and Chrome installed. `pnpm install` brings the right Node with it.

```sh
pnpm install
pnpm dev
# localhost:6700/__turbobook/
pnpm build
# into host/turbobook-static
pnpm serve
# localhost:6701
```

## More

- [docs/development.md](docs/development.md): what is where in the repository, and how to check, measure and compare it.
- [docs/reference.md](docs/reference.md): how each part works in detail.
- [contracts.ts](packages/turbobook/src/shared/contracts.ts): everything that crosses between two runtimes, as types. It also declares some shapes that are not built yet.
- [docs/history/](docs/history/): the design document and the report of the first prototype. They are kept for their measurements and reasons, and are not kept up to date.
- [docs/diagrams/](docs/diagrams/): the pictures on this page are data in `diagrams.ts`. After a change: `pnpm node docs/diagrams/draw.ts`.
