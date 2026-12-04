# Turbobook: architecture, version 2

> **Kept as history.** This is the design document of 4 December 2026 that the second version of the prototype was built from. It is kept for its reasons and its measurements. It is not kept up to date: the explanation of the architecture is the [README](../../README.md), and where the two differ the README is right. One thing to know before reading it: what travels between the runtimes is now told as three wires with two listeners, not as four paths.

This replaces the final advice and its addendum. The contracts are in [`packages/turbobook/src/shared/contracts.ts`](../../packages/turbobook/src/shared/contracts.ts).

> **In the repository since 4 December 2026.** When this note was written, this was where the prototype was going, not where it was: the code on `main` was moved to it piece by piece. The text is the architect's own. Only this note, the path of the contracts above and the list of files in section 8 were changed when it was put here. It refers to documents of earlier rounds that are not in the repository (the final advice and its addendum, the reviewer's table and numbers, the other architect's project, the delete list): read those references as where a decision came from, not as something to look up.
>
> **Corrected on 4 December 2026, after two reviews.** One review ran the navigation rule in Chrome 158 and WebKit 27.2, the other read the contracts as code. Where they found the rule wrong or the file silent, the text below now says what the contracts say. [Section 9](#9-corrected-after-two-reviews) lists every decision. **[review ran]** marks what those reviews measured, **[ran, 4 December]** what was measured while correcting.

> **Changed on 4 December 2026 (SB-2653): how the manager reads the server.** It is decided and built, so what was provisional is gone: views, named reads and writes, an answer that lists its keys. [Section 2.7](#27-how-the-manager-reads-the-server) says what there is instead, and the places that named the old shapes now name the new ones.

> **Built on 4 December 2026 (SB-2668): docs pages in MDX.** Section 2.4 was a plan. It is built as that section says, and the section now also says how, what it costs as measured, and where the three weak spots it foresaw ended up.

Evidence tags: **[ran]** I ran it this round, **[reviewer ran]** the reviewer's number, **[docs]** current docs, **[reasoned]**.

## What matters most

- **The manager talks to a story page by navigating it.** The manager marks the navigation. The story page handles a marked navigation in place, or the browser loads a fresh page. That is one protocol for both, and it is the platform's, not ours. [ran]
- **The server's own browser fills the report cache.** A report is valid for one source revision, which the server reads from Vite's module graph. Stale values are never shown. [ran]
- **The manager is an app of its own.** One clean build links its browser side and its server render, in about 0.2 s. No manager code passes through the user's Vite config. [ran]
- **Docs are MDX. Blocks render in the manager; the author's own JSX is an inline story in a story frame.** The default `Configure.mdx` becomes one frame. [ran]
- **One rule decides where a declaration goes:** what the manager shows without running a story is declared in Node.
- **The manager reads a JSON API through loaders that run on both sides.** Hono for the endpoints, TanStack Router for the pages, TanStack Query for the answers. It is typed from the endpoint to the component. (2.7)
- **The contracts file compiles and its checks pass.** Sections 1 to 8 are settled.

## 1. The whole

### Runtimes

| Runtime                                       | Job                                                                                           | Owns                                               |
| --------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Server (Node, in the user's Vite)             | Derive data from source. Run stories in its own background browser and keep what they report. | Index, component meta, the report cache, revisions |
| Manager (top page, own React, own build)      | Show the UI and hold the session                                                              | Page state                                         |
| Story page (frame, the user's React and Vite) | Run one story at a time                                                                       | Nothing that outlives it                           |

A static build is the server frozen as files. The collector, a test run and a visual test service are other hosts of the same story page.

### Concepts

1. **Page state is a URL.** Story, args and globals. Changing it is a navigation.
2. **A report** is what a run of a story says: a fact (the latest counts) or a stream (a log, in the tab only).
3. **An endpoint** is a route of the server's JSON API: a path, with JSON out. The manager calls it through a client that is typed by the route.
4. **An addon declares** tools, commands, panels and pages in Node, brings its own endpoints in a server file, and preview annotations (CSF4) for the story page. Those annotations are a level outside the preview file's own, and the preview file lists them: `definePreview({ addons: [a11y] })`.

### What crosses

| From → to             | What                            | How                                                                                                                 |
| --------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Server → manager      | Answers of the API              | HTML, and JSON at `<base>/api/<path>.json`. A change signal `{epoch, key, paths}` names the answers to ask again.   |
| Manager → server      | Writes                          | `POST` to an endpoint, dev only. None exists yet.                                                                   |
| Manager → story page  | Page state                      | `frame.contentWindow.navigation.navigate(url, { history: 'replace', info: { turbobook: 2 } })`, at most 15 a second |
| Story page → its host | Reports, proposals, key presses | `window.parent.postMessage`                                                                                         |

### Rules

- The path says what you look at. The query says how: panel, args, globals.
- One tagged JSON encoding is used for URLs, reports, proposals and answers.
- Nobody writes a URL once per input event. A browser limits navigations per window, so each window has one place that writes its URL, at most once per gap and always the last value.
- What the manager shows without running a story is declared in Node.
- No user code runs in the manager page.
- Only runs the server started write shared reports. A tab's reports stay in the tab.

## 2. The points you asked for

### 2.1 One protocol for a fresh page and a switch in place

**Down is a navigation that the host marks, and there is no message.**

- The manager navigates the frame to the next story page URL with the Navigation API, and puts a mark in the navigation's `info`: `{ turbobook: 2 }`.
- The story page listens to its own `navigate` event and intercepts a navigation that carries the mark, and no other. What it then does, in this order:
  - A reload: it runs the story again with the state it has. That is "rerun", which the manager sends as `navigation.reload({ info: { turbobook: 2 } })`.
  - Another story: it imports that story's entry module and runs it.
  - The run it has had failed: it runs again. A failed run has nothing to render again.
  - Same story with new args or globals: it renders again. That is not a new run.
  - The page state it already has: nothing. Sending a URL twice is not a rerun.
- A new run aborts the one it replaces with a signal of the page's own. `event.signal` is the navigation's: the story's own `history.pushState` aborts it too. [review ran]
- The manager catches the two promises that `navigation.navigate` returns. They reject when a later navigation overtakes this one, and an uncaught rejection is reported in the story page's window, where it would look like an error of the story. [review ran]
- It intercepts with `focusReset: 'manual', scroll: 'manual'`. With the defaults, one args change moved a scrolled story from 1200 px to the top and took the focus from an input to `body`. [review ran]
- A navigation without the mark is the story's own and stays the browser's: `history.pushState`, a link to `#section`, a form, `location.reload()`. Under the first rule, which intercepted everything, each of those reran the story with its args gone, and `location.reload()`, which is Vite's full reload, did nothing. [review ran]
- If the page does not intercept, the browser loads a fresh document. That happens when the page is broken, and always across origins or without the Navigation API, where the manager falls back to `location.replace(url)`.
- A story with `parameters.isolate` reloads itself with `location.reload()`. That has no mark, so it is a fresh document. So does a story that was made with another preview file than the one before it: what a preview file brings (a stylesheet, an addon's half) is the document's for good, so a document holds the stories of one preview file.
- The story's module is found from its URL: `<story page>/entry.js`. So nobody has to tell a page where the next story's code is.
- **The manager sends at most 15 navigations a second to a frame, and always the last one.** A browser allows a window 200 navigations in 10 seconds and drops the rest. So a control that is dragged updates the story 15 times a second, not 60. Every frame has a limit of its own: four frames at 15 a second each all arrived. [review ran]

What I ran, in Chrome:

| Case                                              | Result                                                                                                                                       |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Parent replaces the frame's location, other story | Handled in place, same document, top page's history unchanged                                                                                |
| Same URL again                                    | Handler fires again. So the handler itself must do nothing for a state it already has.                                                       |
| A slow navigation followed by a fast one          | The first gets an abort signal; the last wins                                                                                                |
| 300 navigations in a row                          | Median 0 ms, 95th percentile 0.1 ms per navigation. Only because Playwright starts Chrome with its navigation limit off: see the next table. |
| Page does not intercept                           | Fresh document, history unchanged                                                                                                            |
| `iframe.src` instead                              | Works, but adds a history entry. So it is not used.                                                                                          |
| Manager on another origin                         | Fresh document every time. It degrades; nothing breaks.                                                                                      |

What the review ran, in Chrome 158 and WebKit 27.2, with the browser's limit on:

| Case                                                                                  | Result                                                                                         |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| The parent's marked navigation, and a marked reload                                   | Handled in place in both engines                                                               |
| The story's own `replaceState`, `pushState`, hash link, GET form, `location.reload()` | Left alone under the marked rule. Under the first rule each one reran the story.               |
| 250 navigations at slider-drag speed                                                  | 200 handled, no exception, the story stuck on value 200. One more a second later: dropped too. |
| 260 navigations at 17 a second, over 15 s                                             | All arrived, in both engines                                                                   |

What was measured while correcting, for the top page's own URL, which the session writes [ran, 4 December]:

| Case                                                 | Result                                                                                                      |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `history.replaceState` 250 times, as fast as it goes | Chrome: 200 applied, the rest dropped silently. WebKit: 100, then a `SecurityError` on every call for 10 s. |
| The same at 15 a second                              | Chrome: all applied. WebKit: throws from the 101st, because its limit is 10 a second.                       |
| Two writers that each keep 8 a second                | WebKit throws at the 101st write, after 6.4 s. The limit is the window's, not the writer's.                 |

So the manager's own URL has a slower gap than a frame: 8 writes a second (`MANAGER_GAP_MS`), through one place, the session. A control writes through it, and so does a shortcut that repeats while its key is held. React Router, the manager's router at the time, turns a push that throws into a full page load, and does not catch a replace that throws [read]. What has to move faster than a gap, such as the text in a control while it is typed, is the session's state in the tab. Controls and frames read that state, and both URLs follow it.

The Navigation API has been Baseline since January 2026 [docs]. Chrome and WebKit ran; Firefox did not. Where a browser does not fire the event for a navigation started by the parent, the result is a fresh page each time: slower, not broken.

**Up is `window.parent.postMessage`.**

- Every message carries the document id, a run number, the story id and the page's own URL at the moment it is sent. So a message says which args and globals the page had, and a host sees a story that rewrote its own URL.
- A render in place reports nothing of its own, unless it throws. A host that has to know what is on screen loads a fresh page for that state, as the collector does.
- A proposal names a story, args or globals. Args are all the overrides of that story, whole: `undefined` is a real arg value, so leaving a key out is the only way to drop it, and `{}` resets. Globals are a change by key to the session-wide globals, where `undefined` takes a key out.
- A host keeps only the newest run of a frame. Late messages of an earlier story in the same document are dropped by run number.
- Opened alone, `window.parent` is the page's own window. A host that is not the manager adds a listener before load and hears the same messages. [ran] That is the contract for the collector, a test runner and a visual test service.

**This drops the `MessagePort`**, which both first reports and the reviewer liked. Once down became a navigation, the port had one job left. Plain `postMessage` does that job and gives the stand-alone host for free.

**The pool becomes a policy, not a mechanism.** A pooled frame is shown another story with the same navigation.

### 2.2 Reports: who writes, when they are valid, facts and streams

**Writers.** The collector is the build's Chrome run, kept alive in dev. It and a test run are the only writers of shared reports. No POST from a tab, and no clean-run rule. A collector run uses the story's own args, so it is clean by construction.

**Validity.** This answers the other architect's point that I had conceded and left open.

- A story has a revision. It changes when any module its story file reaches changes.
- The server reads that from Vite's client module graph: the importers of the changed file. It runs no user code.
- A stylesheet counts by what it compiles to, not by the files it was compiled from. With `@tailwindcss/vite` every file Tailwind scans is a dependency of the stylesheet, so every save, even of a Markdown note, reached every story and ended every report. [review ran]
- I ran it on the other architect's project. The graph filled in 20 ms by transform only. A change to the fixture, the component, its CSS, the preview file, the global CSS or the SVG each reached the story. An unrelated file reached none.
- A report is valid while its revision equals the story's. An invalid report is never served.
- A read that needs a report asks the collector and waits up to 400 ms. Past that it answers without, and the tab fills the value in. The 400 ms start once the collector's browser is up and has run its first story: the first page after a cold start waits for that, about a second, so its first paint is as final as any other [ran, SB-2653].
- The collector costs 188 ms to launch once and 22 ms per story in dev, on light stories [reviewer ran].
- After a restart, revisions are rebuilt from stored file hashes. [reasoned]

**Facts and streams.** A fact is replaced by the next one: render state (which says whether it was the play function that failed), prepared values, height, accessibility result. A stream is appended to and lives only in the tab: action calls, interaction steps. The message says which, so a host needs no registry. What a stream said and a page that was not there must show, is said once more as a fact when it is complete: a run ends its test with `core/test`, the steps as one list and how it went, so the server has them. **[built, SB-2663]**

**Story and project.** A report is about one story or about the project. The message says which.

**What a tab shows.** For a story it has open: that frame's reports, newest run. For everything else: the server's.

**Status.** Any fact may carry `status` and `count`. A story's status is the worst among its valid facts, read from `status` and nothing else: a failed render says `status: 'error'` itself. So a failure from old code disappears when the code changes, and returns only if the new run fails.

**The sidebar's statuses** are one value of their own, `Statuses`, which the server gives with `Turbobook.statuses()`: the status of every story that has one. They are not in the index, because the index changes with the source and a status with every run. The change key `statuses` says that one changed. What a component or a group shows, the worst below it, is worked out from the rows and these statuses where the tree is made (`rowStatuses`), on the server and in the browser alike. **[built, SB-2677]**

**Without Chrome on the machine** the server has no reports. Values and heights come from the tab after first paint, every time. The UI therefore keeps a "not here yet" state. It is not dead code.

### 2.3 Project facts, and the rule for Node

- `globalTypes`, `initialGlobals` and project parameters are the project fact `core/project`. Any story's run reports it, and the collector keeps it under the preview file's revision.
- The server merges it into one list: `Project.tools`. The toolbar renders that list on any page, including docs and settings pages where no story runs.
- A tool is one shape: something in the toolbar that sets a global. An addon's manifest and a `globalTypes` entry both produce it. The `Command{global}` variant is gone.
- Story order, the brand and project tags move to the plugin options. The server needs them before any story runs.
- Toolbar menus fall under the same rule. Whether they move to Node too is the product owner's call (question 1). The contract takes both sources, so nothing waits for it.

### 2.4 Docs: blocks in the manager, the author's own JSX in a frame

**What an author writes: MDX.** The split runs through the page, one rule, applied from the top down:

| In the file                                                                                          | Where it renders                                                                 |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Markdown                                                                                             | Manager, as data                                                                 |
| An element imported from a blocks module (title, description, canvas, controls, source, props table) | Manager. Its props must be data: literals, a story reference, an imported asset. |
| Any other JSX or expression                                                                          | An **inline story**: an unnamed story made from that piece, in a story frame     |
| `import` and `export` lines                                                                          | Module code, shared by the file's inline stories                                 |

- Neighbouring pieces of the author's JSX are one inline story, so one frame.
- An inline story is a story. It has an id (`<docs id>-inline-1`), a story page, an entry module, a height report, and the tag `inline` that keeps it out of the sidebar. Nothing new is needed for it.
- The split is one plugin over `@mdx-js/mdx`. It writes the article as data for the manager, and a CSF4 module with one story per piece.

**As built (SB-2668)** [ran]:

- **One run of MDX's compiler gives both halves.** The plugin sits in the compiler where the file is a tree of HTML elements with MDX's own nodes among them. It reads the parts for the manager off that tree (`DocsPart` in the contracts), and leaves in the tree only the module code and one component per piece of the author's JSX. The compiler then writes what is left as a module, as it would any MDX file. 12 ms for a page. A file is compiled twice, by two readers that each keep one half: the index keeps the parts, Vite's transform the module.
- **The module is a story file of the user's own graph.** A few lines are added to what the compiler wrote: the docs text's stylesheet, the project's preview file, a meta, and `export const Inline<n> = meta.story({ render })` per piece. So a piece gets the app's React, its styles and the preview file's decorators through the same imports as any story, and the story page, its entry module and the collector needed no change. A static build needed one: an inline story has a story page and no page in the manager.
- **The manager gets data and nothing else.** Markdown crosses as the HTML it stands for. A block crosses as its name and its props, and a prop that names an import crosses as what it names: a story, a story file, a file and an export. The import of the blocks module is taken out of the story page's module, so the blocks module itself is never run.
- **A block has two halves, both the docs addon's.** On the server its name and props become what it shows (a story with its height, a component's props, its controls), inside the one answer of the page. In the manager that is drawn. So a page is complete in the server's HTML and asks for nothing after it.
- **A generated page is the same list of parts**, written down once: title, description, the first story, controls, the other stories.
- **A change to the file** changes the page's parts, which is the change key `docs:<id>`, not `index`: the list of pages is the same list after a sentence was edited.

**The default `Configure.mdx` under this rule** [ran]:

| Piece                                                                                     | Lands in                                                                                       |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `<Meta>`                                                                                  | Manager, and the index                                                                         |
| The inline `RightArrow` component and 14 image imports                                    | Module code, shared                                                                            |
| Four `<div>` sections (77 HTML elements, 14 uses of `RightArrow`) and the `<style>` block | **One frame.** They are neighbours, so the styles sit in the same document as what they style. |

**Cost.** I use the reviewer's numbers for a preview file with 300 to 1,000 modules behind it, in dev.

- A fresh frame costs 62 to 97 ms. A switch in place costs 16 ms.
- Twenty fresh frames cost 1.1 to 2.6 s.
- So frames load only near the viewport, and the pool reuses live frames as you scroll and as you move between pages.
- What stays: the first load of a docs page pays a fresh document for each frame that is visible at once. Frames share the manager's main thread, so five visible frames at that weight are 0.3 to 0.5 s of work. [reasoned from the reviewer's table]

**Measured (SB-2668)**, on the static build, with nothing cached: the README's [Docs pages](README.md#docs-pages) has the table. In short: MDX costs the manager 0.4 KB of JavaScript and no request. A piece of the author's JSX costs a frame, 4 files and 4.6 KB of its own, and no time that could be measured. A written page of 6 frames, all in view, has its stories shown at 117 ms, a generated one of 24 at 183 ms, and no task on the shared thread was over 50 ms. These are light stories behind a light preview file: the reviewer's numbers above are for a heavy one, and that case is still not measured.

**A story on a docs page is shown, and not played** (SB-2668). A docs frame says so to its story page with a global, `shownOnly`. Two things were measured before that was decided. A play function that focuses an element scrolls the page around the frame: a page of ten frames, six of them stories that play, was 3,000 px down after load. And every frame ran the accessibility check, about 11 ms of the shared thread each and 183 KB once, for a result no docs page shows.

**First paint is final.** The manager renders the article on the server. Every frame gets its height from the `core/height` fact, which the collector measured at the docs column's width. That holds in dev and in a static build. Two limits: on a narrower screen the measured height is for another width, and without Chrome there is no height ahead.

**Weak spots, and what I would do**

| Weak spot                                                   | What happens                                                                                                                                      | What I would do                                                                                                                              | As built                                                                                                                                                                                                                   |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The author's JSX inside a sentence                          | The whole paragraph becomes an inline story. It costs a frame for a line of text. The frame page loads the docs text styles so it reads the same. | Allow it, with a warning that names the cost. No special case.                                                                               | So. The server warns, with the line. Only what Markdown made is styled on the story page, element by element, so nothing of the app's is touched. The text there is in the system's font, not the manager's own.           |
| The author's component wrapping a docs block                | The block would sit inside a frame, where the manager cannot render.                                                                              | A clear error. Inside your own JSX you can render the story itself, since a CSF4 story is a component.                                       | The page says it where the piece stands, with the line, and shows the rest. The same for a block in a sentence or a list, and for a prop that is not data. A story here has no component to render yet.                    |
| A docs component the author writes and wants in the manager | It must be written for the manager: its React, its UI kit.                                                                                        | Allow it as what it is: a local addon that declares a block. The split rule does not change, because the element comes from a blocks module. | Half. A manifest names its blocks module (`blocks`), so the split sends such an element to the manager. Only the docs addon's own blocks are drawn there: how another addon brings the two halves of a block is not built. |

So "the docs components" can include ones users write, as addon blocks. The app's own components never run in the manager.

### 2.5 The manager's build, and what the server render needs

- One `createBuilder` run with our own clean config builds two environments from one generated entry: the browser bundle and the server render bundle. Vite's docs say `createBuilder` supersedes `build` for this [docs].
- React is bundled into the server bundle, so the server render has one React whatever the host app installed.
- I ran it: both bundles in 197 to 287 ms. The server bundle imports in plain Node in 4 ms and holds one copy of React. I did not render a page with it.
- The delete list then holds: the module server, `sbcore://`, the React facades, the `turbobook:node:` modules, the `.mjs` naming trick and the patching of the host's plugins.
- Server parts of addons (their endpoints) are in the same server bundle.
- A change to addon source links again and reloads the manager. The change key is `link`.
- It stays two environments: the manager reads through loaders that run on both sides (2.7), not through server components.

### 2.6 Overlaps removed

| The reviewer's overlap                                  | Now                                                                                                                                                       |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Command{global}` against a `globalTypes` toolbar entry | One `Tool` shape                                                                                                                                          |
| Three read paths                                        | Two sources: server answers and the live frame. `badge` is gone; a tab shows the `count` of a fact. Which fact is not decided: nothing shows a count yet. |
| `styles` still in the shape                             | Removed. CSS is part of the manager's graph.                                                                                                              |
| `useWrite().pending`                                    | Removed. A write returns a promise; pending is the caller's React transition [docs].                                                                      |
| `perStory` meaning two things                           | Two hooks: a session global is in the URL, a story global is not                                                                                          |
| A command cannot run manager code                       | A command's label is data. Its `run` is a small module loaded on first use.                                                                               |

### 2.7 How the manager reads the server

- **The server's data is a JSON API.** An endpoint is a route of a Hono app, and its path is its address: `<base>/api/<path>.json`. It is the same for the manager, for a command line and for an agent, from the dev server and as a file of a static build. A path and never a query, because a file server ignores a query.
- **A page is a route of TanStack Router**, used as a library. The server and the browser make the same router from the same route table. A route's loader is ordinary code that runs on both sides and asks the API: inside the same process on the server, with a fetch in the browser. Loader and component are one module, nothing is taken out of the browser's build, and there is no transform.
- **TanStack Query keeps the answers.** A loader and a component ask with the same words, so an answer is fetched once. The answers a page was rendered from travel inside the page: nothing is fetched again on load. An answer is kept until the server says it changed.
- **The types run from the endpoint to the component**, through Hono's client, which is typed by the routes of the app. Nothing is asserted in between. [ran]
- **An addon** exports a Hono app from one server file, and a route module per panel or page. The core mounts the first and adds the second to the route table.
- **The change signal names addresses.** The server learns which keys an answer is computed from while it makes the answer. So a signal says which answers to ask again, and a manager keeps no record of what an answer depends on.
- **A static build** asks the same server for every `GET` of the API and for the page of every URL, and writes them as files.
- **The sidebar's rows and the statuses of the stories are the two answers a page does not carry whole.** Both grow with the number of stories. A page has the rows it shows, each with the status it shows, and the browser fetches all of both once, next to its scripts.

What it replaced: views, named reads and writes, an answer that lists its keys, and a loader in a module of its own that only the server ran. Not chosen: TanStack Start (its static build stands on a part its docs call experimental, and that part failed without a message in a spike), React Router (as a library its loaders rerun on every change of the query, and it has no preload), and a table of endpoints of our own.

What is still ours here: the call of the typed client as query options (`read`), the route table made from the addons, and the two entries.

## 3. The review, change by change

| The reviewer's change                                         | Taken?                                                                                                        |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 1. Decide who fills the cache                                 | Yes. The collector, on demand and in the background.                                                          |
| 2. A validity rule                                            | Yes. Revisions from the module graph (2.2).                                                                   |
| 3. Fill the contract holes                                    | Yes. See section 4.                                                                                           |
| 4. Do not say "20 frames take 100 ms"                         | Yes. That number is gone; the reviewer's table is used.                                                       |
| 5. Finish the addendum                                        | Yes. The server render is linked by the same build (2.5).                                                     |
| Narrower evidence on running stories in Node                  | Accepted. With a DOM shim three of my four lines pass. The conclusion stands: a fake DOM is a second runtime. |
| The `1rem` row was an artifact, the MSW row had a wrong alias | Accepted. Neither changes a decision.                                                                         |
| Give `Down` a `type` field                                    | Went further: no message down. A reserved shape is in the contract.                                           |
| An id per tab and per document                                | In every message up (`doc`), and in the session (`tab`).                                                      |
| The Navigation API "worth a spike"                            | Run, and adopted.                                                                                             |
| Server components are not stable enough                       | Agreed [docs: "experimental and subject to breaking changes in minor/patch releases"]. Not used: see 2.7.     |
| Keep the `MessagePort` (listed as already modern)             | **Not taken.** See 2.1.                                                                                       |

## 4. The contract holes

| Hole                                                          | In `contracts.ts`                                                                                                                                                                                                                                  |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Report envelope: URL and document id                          | `Run`                                                                                                                                                                                                                                              |
| Fact or stream, story or project                              | `ReportMode`, `ReportScope`, on every report message                                                                                                                                                                                               |
| The `prepared` type                                           | `Prepared`                                                                                                                                                                                                                                         |
| `Index`, `Story`, `ComponentMeta`                             | Section 5                                                                                                                                                                                                                                          |
| Who merges argTypes with component meta                       | The server, once, inside `Turbobook.story()`: `MergeArgTypes`                                                                                                                                                                                      |
| Key scheme of the change signal, and which answers a key hits | `ChangeKey`, `ChangeSignal`: a signal names the addresses                                                                                                                                                                                          |
| The input a view's read receives                              | Gone with views. A route's loader gets the parameters of its path, and asks an endpoint with them.                                                                                                                                                 |
| Both URL formats, as code                                     | `storyPageUrl`, `parseStoryPageUrl`, `storyEntryUrl`, `managerHref`, `parseManagerHref`                                                                                                                                                            |
| A command's input, a write's result                           | `CommandInput`, `CommandContext`. A write is an endpoint: its result is that endpoint's answer.                                                                                                                                                    |
| A host that is not the manager                                | Section 3 of the file                                                                                                                                                                                                                              |
| The user's manager file                                       | Needs none. The brand is a plugin option.                                                                                                                                                                                                          |
| Project tags                                                  | Plugin option `tags`                                                                                                                                                                                                                               |
| What a hot update does                                        | Section 3 of the file                                                                                                                                                                                                                              |
| An outside addon is registered twice                          | Kept. `Addon.preview` lets the plugin warn when the preview import is missing. Built that way (SB-2663): the half is annotations, the preview file lists it in `addons`, and the plugin reads the preview file's imports each time it compiles it. |
| `vite` does not say which graph                               | The user's graph only. The manager's graph takes no plugins.                                                                                                                                                                                       |

## 5. The cut

**Step 0.** `contracts.ts` goes on `main` as `packages/turbobook/src/shared/contracts.ts`.

**In flight: what each owns**

| Builder            | Owns                                                                                                                                                                 | Note                                                                                                                  |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| One graph          | `plugin/index.ts`, `modules.ts`, `routes.ts`, `scripts/prebuild.ts`, `src/manager/client.tsx`, `server.tsx`, and the manager parts of `plugin/dev.ts` and `build.ts` | Scope grows by the server render bundle (2.5). Until it merges, nobody else edits `index.ts`, `dev.ts` or `build.ts`. |
| Shell              | `routes/root.tsx`, `routes/story.tsx`, `components/toolbar.tsx`, layout, `styles.css`, `components/ui/*`                                                             | Gives the sidebar one mount point. Does not touch `routes.ts`.                                                        |
| Sidebar            | `components/sidebar.tsx`, `shared/tree.ts`, the root's loader                                                                                                        | Exports a component. Does not edit `root.tsx`.                                                                        |
| Controls           | `packages/addon-controls`, and the session: `src/manager/session.ts` (replaces `args.ts`)                                                                            | The session is args per story, globals and the URL, using the contract's functions.                                   |
| UI comparison tool | `tools/`                                                                                                                                                             | A tool for the others, not a gate.                                                                                    |

**Can start the moment the contracts file is on `main`**

| Piece          | Owns                                                                                                                                                                                                                                                                               |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Story page     | `src/preview/*`, `plugin/story-page.ts`, `components/story-frame.tsx`, and the manager's report store `src/manager/reports.ts` (replaces `preview-store.ts`)                                                                                                                       |
| Server reports | New files first: `plugin/reports.ts`, `collector.ts` (takes over `measure.ts` and `heights.ts`), `revisions.ts`, `signal.ts`. Also `story-index.ts`, `server-api.ts`, `packages/component-meta`. It wires into `dev.ts` and `build.ts` in one small commit after One graph merges. |

**After Story page and Server reports**

| Piece                                   | Owns                                                                                                                      | Also needs |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Toolbar tools and globals               | The shell builder continues                                                                                               | Session    |
| Actions, Interactions, `turbobook/test` | `packages/addon-actions`, a new interactions addon, `src/preview/test.ts`                                                 |            |
| Statuses, tests, accessibility          | New addons; status icons together with Sidebar                                                                            |            |
| Docs                                    | `packages/addon-docs`, `plugin/mdx.ts` (the MDX split, which took the place of `plugin/markdown.ts`), and the pool policy | Session    |

**Done (SB-2653):** how the manager reads (2.7): `src/server/api.ts`, `src/manager/read.ts` and `router.tsx`, the addon manifests, the generator in `routes.ts`. The loader modules are gone.

**Collisions resolved**

| Collision                               | Resolution                                                           |
| --------------------------------------- | -------------------------------------------------------------------- |
| `build.ts` and `dev.ts`                 | One graph first. Server reports writes new files and wires in after. |
| The generated entry                     | One graph owns it.                                                   |
| The frame component                     | Story page only. Others use `<StoryFrame>` and `useReport`.          |
| `root.tsx`                              | Shell only.                                                          |
| Docs listed as "start today"            | Corrected: it starts after Story page, Server reports and Session.   |
| The manager's report store had no owner | Story page.                                                          |

## 6. For the product owner

1. **Do toolbar menus move to Node too?** Today they are `globalTypes` in the preview file, so the server learns them only after a story ran.
   - Move them to the plugin options, next to story order. The toolbar is then right on first paint always, even without Chrome, and there is one way to declare a tool. The list of values is then written apart from the decorator that uses it. _Recommended._
   - Keep them in the preview file. Nothing changes for authors. The toolbar depends on the collector.
2. **Chrome on the dev machine.** The collector needs a browser.
   - Use the system's Chrome when it is there, and fall back to late values. _This is the default._
   - Download a browser with Storybook, about 150 MB. First paint is then final for everyone.
3. **Stories share a document when you switch** (the pool and in-place switching). Global side effects can leak between stories, as in today's Storybook. `parameters.isolate` gives a story a fresh page. The alternative is a fresh page by default with sharing as the opt-in, at 62 to 97 ms per switch behind a heavy preview file.
4. **The author's JSX inside a sentence costs a frame for that paragraph.** Allow it with a warning (recommended), or make it an error.
5. **Docs components written by users** run in the manager as blocks of a local addon. Allow it (recommended), or keep blocks to Storybook's own.
6. **May a tab ever write shared state to the server?** Nothing in version 2 needs it. A visual test addon that writes statuses from the manager would.
7. **To know, not to decide:** in a static build, a deep link to another panel, or with args, paints the default first. A file server cannot read a query.

## 7. Still uncertain

| Uncertain                                                                           | Test                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The parent's navigation reaching the page's handler in Firefox and in Safari itself | It works in Chrome 158 and in Playwright's WebKit 27.2 [review ran]. Run the navigation script in the other two. The fallback is a fresh page.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| A story's own controlled input, typed in fast                                       | Each key press is a proposal, and the answer comes down at most 15 times a second. Type fast in such a story and look for lost characters.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| A kept Chrome on a heavy project                                                    | Memory, and time to collect 2,000 stories at a real preview weight.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Leaks when stories share a document                                                 | Switch through stories with CSS-in-JS, portals and global listeners; compare with a fresh page.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| The server render from the linked bundle                                            | Render a page with it; check hydration against the browser bundle.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Revisions after a restart                                                           | Edit a fixture while the server is down; the story's reports must be invalid at start.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| The first load of a docs page with many visible frames                              | Measure at 300 and 1,000 modules, with heights from the cache. Measured on the light example project (2.4): 24 frames, stories shown at 183 ms. The heavy case is open.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| The height of a frame whose story is shown and not played                           | The server's browser measures a run that played, so a story that grows while it plays has a docs frame taller than what it shows (12 of 68 here). Decide with the question of where a frame's height comes from.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| The step debugger on state alone                                                    | Build it on a story global. If it needs an event, the reserved `Down` shape is there. **The page's side is built that way (SB-2654):** the global `pauseAfter` holds a play function after step n, moves the hold and lets go, and going back is a rerun. No event was needed. **The controls are built too (SB-2667),** in the Interactions panel: a step says whether it can wait (`waits`), the debugger stands only before such a step, and the panel derives "holding" from the global, the steps and a run that is not over. Open: the page does not say that it holds, so between two steps the panel says it a moment early. |
| An addon's check on a large page                                                    | The accessibility check runs axe on the story page's own thread, after the browser has made a frame of the story and its test is over. On the example stories that is 2 to 13 ms once axe is in the page. Next to a table of 2,000 rows it is 0.8 s, and a frame shares that thread with the manager. Decide with a real project whether the check should wait for idle time, run in a worker's copy of the page, or wait until someone asks.                                                                                                                                                                                        |

## 8. Files

| File                                                                                                       | What                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`packages/turbobook/src/shared/contracts.ts`](../../packages/turbobook/src/shared/contracts.ts)           | The contracts. It type-checks under the repository's own settings (`pnpm typecheck`, TypeScript 6.0.3, `strict`).                                    |
| [`packages/turbobook/src/shared/contracts.test.ts`](../../packages/turbobook/src/shared/contracts.test.ts) | The 15 round-trip checks of the URL formats and the encoding, and one test per fault the reviews found in the code: 22 tests. `pnpm test` runs them. |

The four spikes behind the **[ran]** tags are not in the repository: the navigation spike (`nav.mjs`), the browser and server bundles with `createBuilder` (`link-both.mjs`), revisions from the module graph (`graph.mjs`) and the default `Configure.mdx` under the split rule (`split.mjs`). They are one-off scripts with paths of the architect's machine in them, and they changed nothing in either repository.

## 9. Corrected after two reviews

The contracts were corrected on 4 December 2026. The first review ran the navigation rule in two browsers. The second read the contracts as code. A third reviewed the corrections and ran them again. Every decision is here, with its reason in one line.

**The way down**

| Decision                                                                                                                                       | Why                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| The page intercepts only a navigation whose `info` is `{ turbobook: 2 }`                                                                       | The story's own navigations and Vite's reload must stay the browser's                                      |
| `focusReset: 'manual', scroll: 'manual'`                                                                                                       | The defaults scroll to the top and drop the focus on every args change                                     |
| Rerun is `navigation.reload({ info: { turbobook: 2 } })`. The state a page already has does nothing.                                           | Otherwise every repeated send, such as the last one of a throttle, runs play again                         |
| A marked navigation to a page whose run failed starts a new run                                                                                | A failed run has nothing to render again                                                                   |
| A frame gets at most one navigation every 66 ms, and always the last one. Its frame component keeps the gap.                                   | The browser's limit: 200 in 10 s, per frame                                                                |
| The manager's own URL gets at most one write every 125 ms, and always the last one. The session keeps the gap, for everything that can repeat. | The limit is the window's, not the writer's: 200 in 10 s in Chrome, and 100 in WebKit, which throws        |
| The session's state is in the tab. Controls and frames read it, and both URLs follow it.                                                       | A URL cannot be written per key press, and a frame fed from the manager's URL would get 8 updates a second |
| The host catches the two promises of `navigation.navigate`                                                                                     | Their rejection would be reported in the story page as the story's error                                   |
| The page aborts a run with its own signal, not `event.signal`                                                                                  | The story's own `pushState` aborts `event.signal`                                                          |
| A host that hears nothing two seconds after `load` sends its URL once more with `location.replace`, and only then calls the page failed        | A story that pushed its own path and was then reloaded sits on the app's page at that path                 |

**The way up**

| Decision                                                                                                    | Why                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `url` in a message is the page's own URL when the message is sent                                           | The URL the run started with is stale after the first args change                                                                                                                                       |
| A render in place reports nothing of its own, unless it throws                                              | A report with the new URL can be overtaken by one of the old render, so it would not prove what is on screen. A host that must know loads a fresh page.                                                 |
| A proposal's `args` are all the overrides of the story, whole                                               | `undefined` is a real arg value, so a patch could never drop an override. `{}` is reset. The cost: built from the page's state, it can overwrite a control's newer value of another arg within one gap. |
| A proposal's `globals` are a change by key to the session-wide globals, always; `undefined` takes a key out | Globals are separate settings of separate tools. What the session keeps for one story is not touched and stays on top.                                                                                  |
| A proposal's values are encoded, like everything else that crosses                                          | A function or an `undefined` does not survive every way a host reads a message                                                                                                                          |
| `isUp` checks the version, the whole envelope and the type, and not what the message carries                | It tells a story page's message from anyone else's. A page of this version sends the rest right.                                                                                                        |
| The caller of `report()` encodes the fields that hold a user's value                                        | Only a report's definition knows which fields those are. `Encoded` names the type.                                                                                                                      |
| A failed render carries `status: 'error'`; a render that worked carries no status                           | A status is read from `status` alone, and a story that merely rendered has nothing to show in the sidebar                                                                                               |

**Data**

| Decision                                                                                                                                             | Why                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| The sidebar's statuses are `Statuses`, from `Turbobook.statuses()`, change key `statuses`                                                            | The index stays what the source says; a status changes with every run                                              |
| `Turbobook.story(id)` answers `undefined` for an id that does not exist                                                                              | `Turbobook.component()` does the same, and a story can be gone between the list and the call                       |
| Every manager location has `globals`, a settings or addon page too                                                                                   | They are the session's, and the toolbar is on every page                                                           |
| `CommandContext.go` takes a `Place`: a location without args and globals                                                                             | A command cannot know the session's part. The session fills it in.                                                 |
| `parseManagerHref` answers `null` for a URL outside the base; neither parser throws                                                                  | `parseStoryPageUrl` did so already. A broken id is a page the router does not find.                                |
| `encodeValue` ends a walk at a cycle, past 12 levels, and past 10,000 arrays and objects, each with a marker. An object used twice is encoded twice. | A cycle is endless. Objects that point at each other have no end of paths: twelve mutual friends encoded to 51 MB. |
| An invalid date encodes as `{ $date: 'Invalid Date' }` and decodes to an invalid date                                                                | It stays a date, so a date control can show it as empty                                                            |
| An inline story's id is `<docs id>-inline-<n>`, with one `--`                                                                                        | It is then made like any story id: the title before `--`, the name after                                           |
| A control for an arg that no prop describes is inferred from the story's own value of it                                                             | No new field on a declared argType                                                                                 |
| `StoryEntry.description` is the doc comment above the story's export                                                                                 | `main` has it today, and the index is where text from the source lives                                             |
| `Prop.kind` is a list of names, those of Storybook's component meta                                                                                  | The control is inferred from it                                                                                    |
| A `ModulePath` is resolved from the file that declares it, like an import there                                                                      | No second rule for finding a module                                                                                |
| The change signal's address is a function, `eventsUrl(base)`                                                                                         | The story page's URLs are functions too                                                                            |

**Left as it was, and why**

| Point                                                                                                                                                            | Why                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| How a view reads: `View`, `Read`, `Write`, `ServerPart`, `WriteResult`, `Answer`, `ManagerHooks`, the `read:` key, the address of a read's answer and of a write | No longer left: all of them are gone from the file since SB-2653. Section 2.7 says what there is instead.                                                                                                                                  |
| Toolbar menus: `scope: 'project'`, `ProjectFacts`, `Project.facts`, `storyId: null`                                                                              | Question 1 of section 6 is the product owner's. If the menus move to the plugin options, all four go.                                                                                                                                      |
| A proposal cannot link to a docs page                                                                                                                            | Nothing needs it yet                                                                                                                                                                                                                       |
| The type of the docs article the server sends the manager                                                                                                        | No longer left (SB-2668). What the split says of a file is `DocsPart`, in the contracts, because the core writes it and an addon reads it. What the manager is sent is the docs addon's own: its endpoint writes it and its page reads it. |
| A page's own query parameters are not in a `ManagerLocation`                                                                                                     | No page has one yet, and a page changes its own parameter on the URL in place                                                                                                                                                              |
| Args in the URL have a size limit, about 16 KB on a fresh page                                                                                                   | Stated in the file. A switch in place does not ask the server.                                                                                                                                                                             |
