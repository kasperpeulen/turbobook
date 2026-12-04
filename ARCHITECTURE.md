# Storybook from scratch: architecture, version 2

This replaces the final advice and its addendum. The contracts are in [`packages/sb/src/shared/contracts.ts`](packages/sb/src/shared/contracts.ts).

> **In the repository since 4 December 2026.** This is where the prototype is going, not where it is: the code on `main` is moved to it piece by piece, and the [README](README.md) describes what runs today. The text is the architect's own. Only this note, the path of the contracts above and the list of files in section 8 were changed when it was put here. It refers to documents of earlier rounds that are not in the repository (the final advice and its addendum, the reviewer's table and numbers, the other architect's project, the delete list): read those references as where a decision came from, not as something to look up.

Evidence tags: **[ran]** I ran it this round, **[reviewer ran]** the reviewer's number, **[docs]** current docs, **[reasoned]**.

## What matters most

- **The manager talks to a story page by navigating it.** The story page handles the navigation in place, or the browser loads a fresh page. That is one protocol for both, and it is the platform's, not ours. [ran]
- **The server's own browser fills the report cache.** A report is valid for one source revision, which the server reads from Vite's module graph. Stale values are never shown. [ran]
- **The manager is an app of its own.** One clean build links its browser side and its server render, in about 0.2 s. No manager code passes through the user's Vite config. [ran]
- **Docs are MDX. Blocks render in the manager; the author's own JSX is an inline story in a story frame.** The default `Configure.mdx` becomes one frame. [ran]
- **One rule decides where a declaration goes:** what the manager shows without running a story is declared in Node.
- **The contracts file compiles and its checks pass.** Sections 1 to 8 are settled. Section 9 (views and how they read) waits for the two spikes.

## 1. The whole

### Runtimes

| Runtime | Job | Owns |
|---|---|---|
| Server (Node, in the user's Vite) | Derive data from source. Run stories in its own background browser and keep what they report. | Index, component meta, the report cache, revisions |
| Manager (top page, own React, own build) | Show the UI and hold the session | Page state |
| Story page (frame, the user's React and Vite) | Run one story at a time | Nothing that outlives it |

A static build is the server frozen as files. The collector, a test run and a visual test service are other hosts of the same story page.

### Concepts

1. **Page state is a URL.** Story, args and globals. Changing it is a navigation.
2. **A report** is what a run of a story says: a fact (the latest counts) or a stream (a log, in the tab only).
3. **A read and a write** are named server functions with JSON in and out.
4. **An addon declares** tools, commands and views in Node, and brings preview annotations (CSF4) for the story page.

### What crosses

| From → to | What | How |
|---|---|---|
| Server → manager | Answers of reads | HTML and data files. Each answer lists the keys it was computed from. A change signal `{epoch, key, version}` says when to ask again. |
| Manager → server | Writes | `POST`, dev only. The result is `{ok, value}` or `{ok, error}`. |
| Manager → story page | Page state | `frame.contentWindow.location.replace(url)` |
| Story page → its host | Reports, proposals, key presses | `window.parent.postMessage` |

### Rules

- The path says what you look at. The query says how: panel, args, globals.
- One tagged JSON encoding is used for URLs, reports and answers.
- What the manager shows without running a story is declared in Node.
- No user code runs in the manager page.
- Only runs the server started write shared reports. A tab's reports stay in the tab.

## 2. The points you asked for

### 2.1 One protocol for a fresh page and a switch in place

**Down is a navigation, and there is no message.**
- The manager replaces the frame's location with the next story page URL.
- The story page listens to its own `navigate` event and intercepts it.
  - Same story with new args: it renders again.
  - Another story: it imports that story's entry module and runs it.
  - The same URL again: it runs the story again. That is "rerun", with no counter.
- If the page does not intercept, the browser loads a fresh document. That happens when the page is broken, and always across origins.
- A story with `parameters.isolate` reloads itself, which is also a fresh document.
- The story's module is found from its URL: `<story page>/entry.js`. So nobody has to tell a page where the next story's code is.

What I ran, in Chrome:

| Case | Result |
|---|---|
| Parent replaces the frame's location, other story | Handled in place, same document, top page's history unchanged |
| Same URL again | Handler fires again |
| A slow navigation followed by a fast one | The first gets an abort signal; the last wins |
| 300 navigations in a row | Median 0 ms, 95th percentile 0.1 ms per navigation |
| Page does not intercept | Fresh document, history unchanged |
| `iframe.src` instead | Works, but adds a history entry. So it is not used. |
| Manager on another origin | Fresh document every time. It degrades; nothing breaks. |

The Navigation API has been Baseline since January 2026 [docs]. I ran Chrome only. If another browser does not fire the event for a navigation started by the parent, the result is a fresh page each time: slower, not broken.

**Up is `window.parent.postMessage`.**
- Every message carries the document id, a run number, the story id and the URL it ran under.
- A host keeps only the newest run of a frame. Late messages of an earlier story in the same document are dropped by run number.
- Opened alone, `window.parent` is the page's own window. A host that is not the manager adds a listener before load and hears the same messages. [ran] That is the contract for the collector, a test runner and a visual test service.

**This drops the `MessagePort`**, which both first reports and the reviewer liked. Once down became a navigation, the port had one job left. Plain `postMessage` does that job and gives the stand-alone host for free.

**The pool becomes a policy, not a mechanism.** A pooled frame is shown another story with the same `location.replace`.

### 2.2 Reports: who writes, when they are valid, facts and streams

**Writers.** The collector is the build's Chrome run, kept alive in dev. It and a test run are the only writers of shared reports. No POST from a tab, and no clean-run rule. A collector run uses the story's own args, so it is clean by construction.

**Validity.** This answers the other architect's point that I had conceded and left open.
- A story has a revision. It changes when any module its story file reaches changes.
- The server reads that from Vite's client module graph: the importers of the changed file. It runs no user code.
- I ran it on the other architect's project. The graph filled in 20 ms by transform only. A change to the fixture, the component, its CSS, the preview file, the global CSS or the SVG each reached the story. An unrelated file reached none.
- A report is valid while its revision equals the story's. An invalid report is never served.
- A read that needs a report asks the collector and waits up to 400 ms. Past that it answers without, and the tab fills the value in.
- The collector costs 188 ms to launch once and 22 ms per story in dev, on light stories [reviewer ran].
- After a restart, revisions are rebuilt from stored file hashes. [reasoned]

**Facts and streams.** A fact is replaced by the next one: render state, prepared values, height, play result, accessibility result. A stream is appended to and lives only in the tab: action calls, interaction steps. The message says which, so a host needs no registry.

**Story and project.** A report is about one story or about the project. The message says which.

**What a tab shows.** For a story it has open: that frame's reports, newest run. For everything else: the server's.

**Status.** Any fact may carry `status` and `count`. A story's status is the worst among its valid facts. So a failure from old code disappears when the code changes, and returns only if the new run fails.

**Without Chrome on the machine** the server has no reports. Values and heights come from the tab after first paint, every time. The UI therefore keeps a "not here yet" state. It is not dead code.

### 2.3 Project facts, and the rule for Node

- `globalTypes`, `initialGlobals` and project parameters are the project fact `core/project`. Any story's run reports it, and the collector keeps it under the preview file's revision.
- The server merges it into one list: `Project.tools`. The toolbar renders that list on any page, including docs and settings pages where no story runs.
- A tool is one shape: something in the toolbar that sets a global. An addon's manifest and a `globalTypes` entry both produce it. The `Command{global}` variant is gone.
- Story order, the brand and project tags move to the plugin options. The server needs them before any story runs.
- Toolbar menus fall under the same rule. Whether they move to Node too is the product owner's call (question 1). The contract takes both sources, so nothing waits for it.

### 2.4 Docs: blocks in the manager, the author's own JSX in a frame

**What an author writes: MDX.** The split runs through the page, one rule, applied from the top down:

| In the file | Where it renders |
|---|---|
| Markdown | Manager, as data |
| An element imported from a blocks module (title, description, canvas, controls, source, props table) | Manager. Its props must be data: literals, a story reference, an imported asset. |
| Any other JSX or expression | An **inline story**: an unnamed story made from that piece, in a story frame |
| `import` and `export` lines | Module code, shared by the file's inline stories |

- Neighbouring pieces of the author's JSX are one inline story, so one frame.
- An inline story is a story. It has an id (`<docs id>--inline-1`), a story page, an entry module, a height report, and the tag `inline` that keeps it out of the sidebar. Nothing new is needed for it.
- The split is one plugin over `@mdx-js/mdx`. It writes the article as data for the manager, and a CSF4 module with one story per piece.

**The default `Configure.mdx` under this rule** [ran]:

| Piece | Lands in |
|---|---|
| `<Meta>` | Manager, and the index |
| The inline `RightArrow` component and 14 image imports | Module code, shared |
| Four `<div>` sections (77 HTML elements, 14 uses of `RightArrow`) and the `<style>` block | **One frame.** They are neighbours, so the styles sit in the same document as what they style. |

**Cost.** I use the reviewer's numbers for a preview file with 300 to 1,000 modules behind it, in dev.
- A fresh frame costs 62 to 97 ms. A switch in place costs 16 ms.
- Twenty fresh frames cost 1.1 to 2.6 s.
- So frames load only near the viewport, and the pool reuses live frames as you scroll and as you move between pages.
- What stays: the first load of a docs page pays a fresh document for each frame that is visible at once. Frames share the manager's main thread, so five visible frames at that weight are 0.3 to 0.5 s of work. [reasoned from the reviewer's table]

**First paint is final.** The manager renders the article on the server. Every frame gets its height from the `core/height` fact, which the collector measured at the docs column's width. That holds in dev and in a static build. Two limits: on a narrower screen the measured height is for another width, and without Chrome there is no height ahead.

**Weak spots, and what I would do**

| Weak spot | What happens | What I would do |
|---|---|---|
| The author's JSX inside a sentence | The whole paragraph becomes an inline story. It costs a frame for a line of text. The frame page loads the docs text styles so it reads the same. | Allow it, with a warning that names the cost. No special case. |
| The author's component wrapping a docs block | The block would sit inside a frame, where the manager cannot render. | A clear error. Inside your own JSX you can render the story itself, since a CSF4 story is a component. |
| A docs component the author writes and wants in the manager | It must be written for the manager: its React, its UI kit. | Allow it as what it is: a local addon that declares a block. The split rule does not change, because the element comes from a blocks module. |

So "the docs components" can include ones users write, as addon blocks. The app's own components never run in the manager.

### 2.5 The manager's build, and what the server render needs

- One `createBuilder` run with our own clean config builds two environments from one generated entry: the browser bundle and the server render bundle. Vite's docs say `createBuilder` supersedes `build` for this [docs].
- React is bundled into the server bundle, so the server render has one React whatever the host app installed.
- I ran it: both bundles in 197 to 287 ms. The server bundle imports in plain Node in 4 ms and holds one copy of React. I did not render a page with it.
- The delete list then holds: the module server, `sbcore://`, the React facades, the `sb:node:` modules, the `.mjs` naming trick and the patching of the host's plugins.
- Server parts of addons (reads and writes) are in the same server bundle.
- A change to addon source links again and reloads the manager. The change key is `link`.
- If the server components spike succeeds, this becomes three environments and the timing must be measured again.

### 2.6 Overlaps removed

| The reviewer's overlap | Now |
|---|---|
| `Command{global}` against a `globalTypes` toolbar entry | One `Tool` shape |
| Three read paths | Two sources: server answers and the live frame. `badge` is gone; a tab shows the `count` of a fact. Which fact, is decided with the view shape. |
| `styles` still in the shape | Removed. CSS is part of the manager's graph. |
| `useWrite().pending` | Removed. A write returns a promise; pending is the caller's React transition [docs]. |
| `perStory` meaning two things | Two hooks: a session global is in the URL, a story global is not |
| A command cannot run manager code | A command's label is data. Its `run` is a small module loaded on first use. |

## 3. The review, change by change

| The reviewer's change | Taken? |
|---|---|
| 1. Decide who fills the cache | Yes. The collector, on demand and in the background. |
| 2. A validity rule | Yes. Revisions from the module graph (2.2). |
| 3. Fill the contract holes | Yes. See section 4. |
| 4. Do not say "20 frames take 100 ms" | Yes. That number is gone; the reviewer's table is used. |
| 5. Finish the addendum | Yes. The server render is linked by the same build (2.5). |
| Narrower evidence on running stories in Node | Accepted. With a DOM shim three of my four lines pass. The conclusion stands: a fake DOM is a second runtime. |
| The `1rem` row was an artifact, the MSW row had a wrong alias | Accepted. Neither changes a decision. |
| Give `Down` a `type` field | Went further: no message down. A reserved shape is in the contract. |
| An id per tab and per document | In every message up (`doc`), and in the session (`tab`). |
| The Navigation API "worth a spike" | Run, and adopted. |
| Server components are not stable enough | Agreed [docs: "experimental and subject to breaking changes in minor/patch releases"]. Section 9 stays provisional until the spike reports. |
| Keep the `MessagePort` (listed as already modern) | **Not taken.** See 2.1. |

## 4. The contract holes

| Hole | In `contracts.ts` |
|---|---|
| Report envelope: URL and document id | `Run` |
| Fact or stream, story or project | `ReportMode`, `ReportScope`, on every report message |
| The `prepared` type | `Prepared` |
| `Index`, `Story`, `ComponentMeta` | Section 5 |
| Who merges argTypes with component meta | The server, once, inside `Sb.story()`: `MergeArgTypes` |
| Key scheme of the change signal, and which reads a key hits | `ChangeKey`, `ChangeSignal`, `Answer` |
| The input a view's read receives | `ViewInput` (provisional with views) |
| Both URL formats, as code | `storyPageUrl`, `parseStoryPageUrl`, `storyEntryUrl`, `managerHref`, `parseManagerHref` |
| A command's input, a write's result | `CommandInput`, `CommandContext`, `WriteResult` |
| A host that is not the manager | Section 3 of the file |
| The user's manager file | Needs none. The brand is a plugin option. |
| Project tags | Plugin option `tags` |
| What a hot update does | Section 3 of the file |
| An outside addon is registered twice | Kept. `Addon.preview` lets the plugin warn when the preview import is missing. |
| `vite` does not say which graph | The user's graph only. The manager's graph takes no plugins. |

## 5. The cut

**Step 0.** `contracts.ts` goes on `main` as `packages/sb/src/shared/contracts.ts`.

**In flight: what each owns**

| Builder | Owns | Note |
|---|---|---|
| One graph | `plugin/index.ts`, `modules.ts`, `routes.ts`, `scripts/prebuild.ts`, `src/manager/client.tsx`, `server.tsx`, and the manager parts of `plugin/dev.ts` and `build.ts` | Scope grows by the server render bundle (2.5). Until it merges, nobody else edits `index.ts`, `dev.ts` or `build.ts`. |
| Shell | `routes/root.tsx`, `routes/story.tsx`, `components/toolbar.tsx`, layout, `styles.css`, `components/ui/*` | Gives the sidebar one mount point. Does not touch `routes.ts`. |
| Sidebar | `components/sidebar.tsx`, `shared/tree.ts`, `routes/root.loader.ts` | Exports a component. Does not edit `root.tsx`. |
| Controls | `packages/addon-controls`, and the session: `src/manager/session.ts` (replaces `args.ts`) | The session is args per story, globals and the URL, using the contract's functions. |
| UI comparison tool | `tools/` | A tool for the others, not a gate. |

**Can start the moment the contracts file is on `main`**

| Piece | Owns |
|---|---|
| Story page | `src/preview/*`, `plugin/story-page.ts`, `components/story-frame.tsx`, and the manager's report store `src/manager/reports.ts` (replaces `preview-store.ts`) |
| Server reports | New files first: `plugin/reports.ts`, `collector.ts` (takes over `measure.ts` and `heights.ts`), `revisions.ts`, `signal.ts`. Also `story-index.ts`, `server-api.ts`, `packages/component-meta`. It wires into `dev.ts` and `build.ts` in one small commit after One graph merges. |

**After Story page and Server reports**

| Piece | Owns | Also needs |
|---|---|---|
| Toolbar tools and globals | The shell builder continues | Session |
| Actions, Interactions, `sb/test` | `packages/addon-actions`, a new interactions addon, `src/preview/test.ts` | |
| Statuses, tests, accessibility | New addons; status icons together with Sidebar | |
| Docs | `packages/addon-docs`, `plugin/markdown.ts` becomes the MDX split, and the pool policy | Session |

**Waits for the two spikes:** the view shape and the read hooks (`src/manager/api.ts`, the addon manifests, the generator in `routes.ts`). Until then every piece keeps today's loader modules. The move is mechanical.

**Collisions resolved**

| Collision | Resolution |
|---|---|
| `build.ts` and `dev.ts` | One graph first. Server reports writes new files and wires in after. |
| The generated entry | One graph owns it. |
| The frame component | Story page only. Others use `<StoryFrame>` and `useReport`. |
| `root.tsx` | Shell only. |
| Docs listed as "start today" | Corrected: it starts after Story page, Server reports and Session. |
| The manager's report store had no owner | Story page. |

## 6. For the product owner

1. **Do toolbar menus move to Node too?** Today they are `globalTypes` in the preview file, so the server learns them only after a story ran.
   - Move them to the plugin options, next to story order. The toolbar is then right on first paint always, even without Chrome, and there is one way to declare a tool. The list of values is then written apart from the decorator that uses it. *Recommended.*
   - Keep them in the preview file. Nothing changes for authors. The toolbar depends on the collector.
2. **Chrome on the dev machine.** The collector needs a browser.
   - Use the system's Chrome when it is there, and fall back to late values. *This is the default.*
   - Download a browser with Storybook, about 150 MB. First paint is then final for everyone.
3. **Stories share a document when you switch** (the pool and in-place switching). Global side effects can leak between stories, as in today's Storybook. `parameters.isolate` gives a story a fresh page. The alternative is a fresh page by default with sharing as the opt-in, at 62 to 97 ms per switch behind a heavy preview file.
4. **The author's JSX inside a sentence costs a frame for that paragraph.** Allow it with a warning (recommended), or make it an error.
5. **Docs components written by users** run in the manager as blocks of a local addon. Allow it (recommended), or keep blocks to Storybook's own.
6. **May a tab ever write shared state to the server?** Nothing in version 2 needs it. A visual test addon that writes statuses from the manager would.
7. **To know, not to decide:** in a static build, a deep link to another panel, or with args, paints the default first. A file server cannot read a query.

## 7. Still uncertain

| Uncertain | Test |
|---|---|
| The parent's navigation reaching the page's handler in Firefox and Safari | Run the navigation script there. The fallback is a fresh page. |
| A kept Chrome on a heavy project | Memory, and time to collect 2,000 stories at a real preview weight. |
| Leaks when stories share a document | Switch through stories with CSS-in-JS, portals and global listeners; compare with a fresh page. |
| The server render from the linked bundle | Render a page with it; check hydration against the browser bundle. |
| Revisions after a restart | Edit a fixture while the server is down; the story's reports must be invalid at start. |
| The first load of a docs page with many visible frames | Measure at 300 and 1,000 modules, with heights from the cache. |
| The step debugger on state alone | Build it on a story global. If it needs an event, the reserved `Down` shape is there. |
| Views and reads | The two spikes. |

## 8. Files

| File | What |
|---|---|
| [`packages/sb/src/shared/contracts.ts`](packages/sb/src/shared/contracts.ts) | The contracts. It type-checks under the repository's own settings (`pnpm typecheck`, TypeScript 6.0.3, `strict`). |
| [`packages/sb/src/shared/contracts.test.ts`](packages/sb/src/shared/contracts.test.ts) | The 15 round-trip checks of the URL formats and the encoding, as 10 tests. `pnpm test` runs them. |

The four spikes behind the **[ran]** tags are not in the repository: the navigation spike (`nav.mjs`), the browser and server bundles with `createBuilder` (`link-both.mjs`), revisions from the module graph (`graph.mjs`) and the default `Configure.mdx` under the split rule (`split.mjs`). They are one-off scripts with paths of the architect's machine in them, and they changed nothing in either repository.
