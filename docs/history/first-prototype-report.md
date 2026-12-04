# Report: a Storybook manager designed from scratch

> **Kept as history, and never reviewed.** This is the report of the first prototype, from before the manager's data moved to TanStack Router, TanStack Query and Hono, before the story page got its protocol, and before the name Turbobook. Every number in it was measured once, by the one builder who wrote it, on the small example stories of that day, at the commit of that day. The review of its claims that was planned never happened, so read it as a builder's own account. It is not kept up to date. The numbers of today, with how they were measured, are in the [README](../../README.md), and a comparison with Storybook that anyone can repeat with one command is being built.

Every statement is marked: **[V]** verified by running it, **[D]** read in docs or source, **[J]** my judgement.

Measured on an Apple M5 Pro with Chrome 158.0.8127.89, medians of 5 to 7 cold-cache runs. Other agents were using the machine, so read small differences as noise. The raw results are in `tools/results/`.

A second builder later replaced how the manager is built and served ("Linking the manager", below). The sections that describe it and the JavaScript numbers were measured again then, on the same machine; the timings under "Numbers" were not.

## What holds and what does not

| Design point                                                | Verdict                                                                                                                                                                                                  |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Turbobook is a Vite plugin                                  | Holds. One `turbobook()` line in the user's `vite.config.ts`; dev under `/__turbobook/`, static build with `vite build --mode turbobook`. **[V]**                                                        |
| The manager is a guest in the user's Vite                   | **Replaced.** As an environment in the user's config it leaked in four places. It is now linked next to the user's Vite, with a config of its own, and three of the four leaks are gone (below). **[V]** |
| React Router as a library, server rendering, server loaders | Holds. Clean hydration, redirects and errors travel in the data protocol. **[V]**                                                                                                                        |
| No shells with waterfalls                                   | Holds for the manager: 2 request waves in dev and in the static build. The story page is a second document, so its scripts are wave 3. **[V]**                                                           |
| As little JavaScript as possible                            | 207 KB gzip against 1,165 KB today. 68 KB of it is code from packages that pages share: the UI library, the icons, the search. **[V]**                                                                   |
| CSF4 only                                                   | Holds, with a runtime of my own (115 lines), not Storybook's. The index is read without running story files, so the server only knows args that are literals. **[V]**                                    |
| A story is a page                                           | Holds. `/preview/<id>?args=…` renders on its own, with nothing injected and no index. **[V]**                                                                                                            |
| Addons contribute routes                                    | Holds. Three addons, each a 6-line manifest, a server loader and a component. A fourth is a folder outside the workspace with no dependencies and no build. **[V]**                                      |
| Props from React component meta                             | Holds, through an internal hook of the published `@storybook/react`. **[V]**                                                                                                                             |
| State without a sync engine                                 | Holds for the three paths. The router's actions are not used: nothing in the prototype writes to the server through the router. **[V]**                                                                  |
| A static build                                              | Holds on a plain file server. The page no longer grows with the sidebar. The output folder does grow, with stories times panels. **[V]**                                                                 |
| Docs in the manager                                         | Holds, generated and hand-written. Frame heights needed a browser at build time. **[V]**                                                                                                                 |

### Linking the manager

**Before.** The manager had two environments in the user's Vite config: one for its browser code and one for the server that renders it. An environment has its own module graph but shares the user's plugins and top-level config, so four things leaked:

1. Every host plugin ran on the manager's code. The plugin patched each of them to stay out.
2. The host's JSX settings (Fast Refresh, an import source) are top-level config that Vite applies everywhere. The manager compiled its own source and named the result `.mjs` to get past it.
3. On the server, a bare import is resolved by Node from the importer's folder, so an addon got the host's React 18. The plugin generated an ES module over the core's own copy.
4. The preview runtime lives in the Storybook package, so its `react` resolved to the manager's React 19.

And Vite's dev server serves only its `client` environment, so the plugin served the second browser environment itself, rewrote every import URL, and tied the prebuilt core to the addons with a made-up `sbcore://` scheme. **[V]**

**Now.** The plugin links the manager: one Vite app build (`createBuilder`) with a config of its own, using the user's installed Vite and nothing of the user's: not their Vite config, not a `tsconfig.json` or a PostCSS config near a linked file. The core, both halves of every addon and the user's manager file are one module graph. Two environments are built from that one config: the files the browser loads, and one module the server renders pages with. Dev and the static build run the same link; in dev it watches its files and links again. The output is plain files, and the page is tied to them through the build's manifest, which is Vite's documented way to link a built client from a server-rendered page. **[V]**

- **Leaks 1, 2 and 3 are gone**, with the module server, the `sbcore://` scheme, the React facade files, the `.mjs` naming, the patching of the host's plugins, the two environments, the publish-time build and the second Vite server of the static build. Leak 4 is about the story page and is still there. **[V]**
- **An addon is plain imports.** `outside-addon/` has no `package.json`, no dependencies and no build. It imports `react` and `turbobook/manager` (any export of `turbobook` resolves, through the package's own `exports`), uses the manager's Tailwind classes and brings a CSS file of its own. Its state hook works (one React), its styles are in the first paint with JavaScript disabled, and its page still loads in two request waves. A missing export fails when linking, with the file and the line. **[V]**
- **The server render is part of the link**, not left in the user's Vite. Left there, a host that sets a JSX import source of its own (as Emotion and Preact users do) made every manager page an HTTP 500, because the manager's source was compiled with the host's settings. **[V]**
- **Tailwind is compiled at link time**, over the core and the folder of every addon. That puts Tailwind on the user's machine. In return a class used only by an addon just works, and there is one stylesheet with one order. **[V]**

**What it costs.**

|                                                  | Prebuilt core          | Linked                                                              |
| ------------------------------------------------ | ---------------------- | ------------------------------------------------------------------- |
| Link, both halves and the CSS (264 modules each) | 0.9 s, at publish time | 172 to 186 ms, 240 ms inside the dev server and in the static build |
| The same with 800 more modules                   | —                      | 231 to 250 ms                                                       |
| Dev server start until the first complete page   | 550 to 591 ms          | 669 to 731 ms                                                       |
| Saving an addon file until the page shows it     | 182 ms (167 to 789)    | 196 ms (186 to 306)                                                 |
| JavaScript for a story URL with Controls, gzip   | 178.5 KB in 12 files   | 179.8 KB in 12 files                                                |
| JavaScript for a docs URL, gzip                  | 175.4 KB in 11 files   | 158.8 KB in 10 files                                                |

That table was measured before the sidebar and the shell were on `main`. With them, and after the review of this change: a link takes 196 to 248 ms, saving to seeing 189 ms (180 to 289), a story URL is 206.7 KB in 14 files and a docs URL 204.5 KB in 12.

All **[V]** (`tools/link-time.ts`, `tools/save-to-seen.ts`, `tools/measure.ts`; raw numbers in `tools/results/link.json`). The link gives the same output, within 0.6% in size, on Vite 8.0.0, 8.1.0, 8.2.0, 8.3.0 and 8.4.1, and on 8.0.0 the static build passes the checks. **[V]**

The bundler drops almost nothing today: the core already uses nearly all it ships. Code from packages is kept in files of its own: React, the router, and what at least two pages share. Without that last file a story URL was 4 KB and three files more. **[V]**

**What is fragile in it.**

- **Vite decides "production" from `NODE_ENV`, once, for the whole process**, and a dev server has set that to `development`. Without care the link inside a dev server is a development build: React's development JSX against a production React, and the router's development files. The link sets `NODE_ENV` to `production` while Vite resolves its config and puts it back, during the plugin's own start-up hook, before the dev server does anything else. A link in a process of its own would not need this. **[V]**
- Each environment has its own watcher. A link counts as done when neither is building; in every edit traced the two started within 2 ms of each other. If one ever started after the other finished, a page could be rendered by a server module that is one link behind the browser's files, and would reload twice. Building both again from one watcher of our own would rule that out. **[V]** for the trace, **[J]** for the rest.
- **A link that fails changes nothing.** Vite prints the error (twice, once per environment), open pages stay, and the last link that worked keeps serving until a link works again. Only when the very first link fails is there nothing to serve, and the page shows the error. **[V]**
- **What is linked is decided once, when the dev server starts.** A change to the list of addons, to an `addon.ts`, or adding or removing `.turbobook/manager.*` needs a restart of the dev server; removing the manager file without one makes every link fail. **[V]**
- **The link runs wherever the plugin's dev server is created**, also when a tool only loads the user's Vite config to start a server of its own. **[D]**
- **The manager in dev is the production build**: minified, with React's production build, so a hydration mismatch is "Minified React error #418" without the diff. The browser's files have source maps in dev. **[V]**
- **The dev server's memory grows with every link.** In three runs of 200 saves it went from about 570 MB to between 1.6 and 2.4 GB, most of it in the first 40. The server's module is imported under a new name after every link, and Node never forgets a module; with the code from packages in a file of its own that import costs about 0.4 MB (4 MB as one file). The rest is in the bundler's watch mode, and is not tracked down. A day of work on the manager needs a restart now and then. **[V]** for the numbers, **[J]** for where the rest is.
- An edit to a server loader now links again and reloads the page (about 0.2 s). Before, the loader ran again without a reload. **[V]**
- The static build finds a story's component with Vite's `createIdResolver`: the user's aliases and resolve options, but not a resolver that only exists as a plugin. **[D]**

The host page reported React 18.3.1 while the manager ran 19.3.1. **[V]** at the time. Since SB-2678 the host is React 19 too, because it also shows the stories of the manager's own parts and a project has one React: nothing in the repository runs two versions any more.

### No waterfalls, and JavaScript disabled

- Static build, deep URL: the manager is 1 document and then 16 requests in parallel. The story page is requested in that same second wave; its 5 files are wave 3. **[V]**
- Dev: 1 document, then 17 in parallel: the same linked files as the static build. The story page's 17 unbundled modules were 6 more waves; they are 1 now, because the story page gets a preload list too. **[V]**
- With JavaScript disabled the manager page is complete: 11 sidebar rows, the selection, 8 toolbar controls, the three tabs, 5 control rows with their values (`label` is "Button", `primary` is True). 27.8 KB raw, 5.0 KB gzip. **[V]**
- **The canvas is blank without JavaScript.** The story is rendered in the browser. Rendering it on the server would mean running the user's components there. **[V]**
- Canvas settings (background, grid, zoom, viewport) are links, so they work without JavaScript in dev. **[V]**

## Flicker: first paint is final paint for story frames

**What the product owner saw.** On a docs page every frame started at 120 px and jumped to its real height when the story reported it.

**Before.** Static build, `/docs/example-button--docs`: 1 layout shift (0.019) on first load and again on reload; frames went 120,120,120,120 to 68,68,72,64. Dev: 2 shifts (0.047). Switching stories in the canvas: no blank frame in the static build, 15 to 32 ms of blank canvas per switch in dev. **[V]**

**Cause.** A page cannot know how tall a frame's content is before that content has rendered. And a new story is a new document, which starts blank.

**What changed.**

- **The server knows the height.** A browser measures each story once and the server puts the number in the page. The static build opens every story page in the system's Chrome and writes the heights down (`plugin/measure.ts`). In dev the story frames report them and the server keeps them in `node_modules/.cache/turbobook/heights.json`.
- **A frame never changes height while it is on screen.** A frame that was never seen (below the viewport) may still become right.
- **The canvas has two frames.** The next story loads behind the one on screen and takes its place once it has painted.
- The web fonts are `font-display: optional` and preloaded, so text is not swapped after the first paint.
- "Rendered in N ms" left the toolbar and is now a line in the Actions log.

**After.** 0 layout shifts and 0 frame height changes on first load, reload and scroll, in dev and in the static build. 0 ms of blank canvas on a story switch in both. **[V]**

**What it costs, and where it still fails.**

- The static build needs Chrome: 12 ms per story, 24 s for 2,000 stories. Without Chrome the build warns and uses the heights of an earlier run or 120 px. **[V]**
- In dev, a story nobody has measured yet shows at 120 px if it is in view on that first load. It does not move; it is right from the next load. **[V]**
- There is one height per story, measured 958 px wide. On a narrower page a frame in view can be too tall or too short. **[J]**
- A story that grows after it rendered (an accordion, a late image) scrolls inside its frame. **[J]**

**The alternative** is to render stories inline in the manager's document, which needs no heights. It would run the author's code in the manager, share its styles and React, and for a final first paint also run it on the server. I did not build it, so I have no numbers for it. **[J]**

## State

### Who owns what

| State                       | Dev                                                                                                                                              | Static build               | Against the advised table                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- | ------------------------------------------------------------------------------ |
| Index, props, docs content  | Server (loaders)                                                                                                                                 | Files written by the build | Same                                                                           |
| Selection                   | URL path, manager page                                                                                                                           | Same                       | Same                                                                           |
| Args                        | URL `?args=`, manager page                                                                                                                       | Same                       | Same. The server gets no copy except when it renders a URL.                    |
| Canvas settings (globals)   | URL `?bg=&grid=&zoom=&vp=&full=`                                                                                                                 | Same                       | Same                                                                           |
| Open sidebar branches       | Derived from the selected page: its sections and the branches that lead to it. What is opened or closed by hand on top of that is manager memory | Same                       | Same. The server needs no copy, and a reload returns to what the page implies. |
| Tag filter                  | URL `?tags=`, so the server renders the filtered tree                                                                                            | Same                       | Same                                                                           |
| Search text                 | Manager memory                                                                                                                                   | Same                       | Same                                                                           |
| Recently opened pages       | Local storage of the browser. Only shown once the search field has focus, so no first paint depends on it                                        | Same                       | —                                                                              |
| Action log, render report   | Story page produces, manager memory consumes                                                                                                     | Same                       | Same                                                                           |
| Story heights               | Story page produces, manager posts to the server, server keeps a file                                                                            | Measured by the build      | **Differs by mode.** It is the one piece the server needs before first paint.  |
| Run state (tests, statuses) | Not built                                                                                                                                        | Not built                  | —                                                                              |

Session state was already owned by the manager page in both modes, so there was nothing to move. What is missing from the advice is the server's copy for agents. **[J]**

### The three paths

1. **From the UI.** Typing in a control changes the story without reloading its page. Key press to story paint: 12 to 24 ms median over several runs. **[V]** The control keeps what was typed; the URL is the store; the story page is told its next URL.
2. **From the server.** A story file added while the server runs shows in the sidebar after 283 ms, a rename after 76 ms, with no reload; the new story renders. **[V]** One event stream; on a message the client forgets its cached answers and the router revalidates.
3. **From the preview.** A click in the story is a row in the Actions panel; a play function runs. **[V]** The story page posts a message, the manager revalidates, and the panel's `clientLoader` reads the log.

### The checks

| Check                                                                                                | Dev     | Static     |
| ---------------------------------------------------------------------------------------------------- | ------- | ---------- |
| Typing 43 characters, 12 ms apart, with every answer from the server 200 ms late: a value jumps back | No      | No         |
| Requests made while typing                                                                           | 0       | 0          |
| Requests made while changing background, zoom, grid and an arg                                       | 0       | 0          |
| A URL with args, opened cold: story and control both show them, hydration errors                     | Both, 0 | Both, 0    |
| A story page opened on its own, with args: renders, errors                                           | —       | Renders, 0 |

All **[V]**. In the static build a URL with a query string hydrates at the URL the file was rendered for and then moves to the real one, so the story shows its own args for a moment first.

## Numbers

### Time until the story is painted (static build, cold cache)

| Scenario        | Prototype | Current Storybook, measured again | Current, as given |
| --------------- | --------- | --------------------------------- | ----------------- |
| Local           | 67 ms     | 288 ms                            | 259 ms            |
| 4x CPU throttle | 277 ms    | 1,248 ms                          | 1,023 ms          |
| Fast 4G         | 485 ms    | 2,351 ms                          | 2,398 ms          |
| Dev, local      | 78 ms     | not measured again                | 426 ms            |

Same harness for both (`tools/profile.ts`), same session. **[V]** The manager's first contentful paint: 28 ms against 140 ms locally, 296 ms against 1,332 ms on Fast 4G. **[V]**

On Fast 4G the prototype is slower than the plain React page of the brief (230 ms) because the story page is a document inside a document: one more round trip, and it shares the line with the manager's scripts. **[J]**

### JavaScript

| For the deep URL, static build                                                            | Raw          | Gzip         | Files  |
| ----------------------------------------------------------------------------------------- | ------------ | ------------ | ------ |
| React                                                                                     | 218.4 KB     | 67.5 KB      | 1      |
| Router                                                                                    | 97.3 KB      | 31.6 KB      | 1      |
| Other packages that pages share (Base UI, Floating UI, tailwind-merge, icons, the search) | 202.2 KB     | 68.0 KB      | 1      |
| Storybook and addons, with the package code only this page uses                           | 107.4 KB     | 39.6 KB      | 11     |
| **Manager total**                                                                         | **625.3 KB** | **206.7 KB** | **14** |
| Current Storybook manager, measured again                                                 | 4,596 KB     | 1,165 KB     | 49     |

| The preview                                 | Transfer | Decoded  | Requests |
| ------------------------------------------- | -------- | -------- | -------- |
| Prototype, a story page                     | 49 KB    | 141 KB   | 5        |
| Current Storybook, a story                  | 883 KB   | 2,923 KB | 17       |
| Current Storybook, a docs page (addon-docs) | 698 KB   | 2,278 KB | 14       |
| Prototype, a docs page with 4 story frames  | 53 KB    | 565 KB   | 20       |

All **[V]**, measured when the story page was React 18, the story file and a 115-line runtime.

### 2,000 stories (200 components, 10 sections, 2 panels)

|                                                    |                                                                                           |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| A story page of the manager                        | 60.6 KB raw, 7.6 KB gzip (the spikes: 280 to 630 KB)                                      |
| A docs page                                        | 55.1 KB raw, 6.5 KB gzip                                                                  |
| The full sidebar, fetched once next to the scripts | 115.7 KB raw, 8.5 KB gzip                                                                 |
| Build time, 3 runs                                 | 33.0 to 35.8 s: rendering 8 to 9 s, measuring heights 23 to 25 s, bundling 0.1 to 2.3 s   |
| Output                                             | 279 MB in 16,622 files: 4,200 pages, 2,000 story pages, 2,001 redirects, 8,202 data files |

All **[V]**. The page carries only the 221 sidebar rows that are open on it; the rest arrives in parallel and replaces them without a visible change.

**The sidebar at this size** (static build, `tools/sidebar-scale.ts`, results in `tools/results/sidebar-scale-2000.json`). A deep URL paints with the selected row in the middle of the tree, and nothing in the sidebar moves after the first paint. A script at the end of the tree's HTML places it, from the first layout, in every browser; it does not wait for the manager's JavaScript, but with JavaScript switched off altogether the tree stays at its top. (Until SB-2650 this was the CSS property `scroll-initial-target`, which only Chromium knows.) The tree is not virtualized: a row is one element, and opening all 2,410 rows takes 40 to 70 ms from key press to paint. A key in the search field takes one frame; previous and next story 12 to 37 ms. **[V]**

**The output folder is the real cost.** Every story times every panel is a complete page. With 10 panels this project would be about 1.2 GB. **[J]**

### A docs page with 24 stories

|                                                  | Static           | Dev              |
| ------------------------------------------------ | ---------------- | ---------------- |
| Article visible                                  | 56 ms            | 56 ms            |
| Stories in view painted                          | 89 ms            | 160 ms           |
| Frames loaded on load (native `loading="lazy"`)  | 12 of 24         | 12 of 24         |
| JavaScript heap on load, then with all 24 frames | 15.4 MB, 19.3 MB | 20.4 MB, 29.0 MB |
| Heap per frame                                   | 0.3 MB           | 0.7 MB           |

All **[V]**. I chose a fresh document per story and the browser's own lazy loading, with no pool and no reuse: at 141 KB of decoded script per frame there is nothing worth pooling, and every frame keeps its own URL, args and listeners. **[J]** Against 18 MB of decoded script per frame in the team's spike.

## The glue

About 1,850 lines, without the UI components, the routes and the addons.

| Piece                                                                             | Lines | How fragile                                                                                                               |
| --------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------- |
| `plugin/link.ts`: the link of the manager, its watchers, the page's list of files | 219   | Medium. `NODE_ENV` is set while Vite resolves the config. Two watchers are counted by hand. Memory grows with every link. |
| `packages/component-meta`: the extractor                                          | 59    | **High.** An internal hook of the published `@storybook/react` preset, switched on by faking a feature flag.              |
| `plugin/index.ts`: the plugin, the story pages' environment and React             | 163   | Low. The manager is no longer in the user's config.                                                                       |
| `plugin/build.ts`: the static build                                               | 145   | Medium. Uses the static handler's private `match`.                                                                        |
| `plugin/story-index.ts`, `markdown.ts`: reading CSF4 and docs as data             | 316   | Medium. Only literal args, one meta per file.                                                                             |
| `manager/client.tsx`, `server.tsx`: data protocol, answer cache, hydration        | 255   | Medium. Relies on `loader.hydrate` rendering with the page's data while it loads, which I read in the router's source.    |
| `plugin/heights.ts`, `measure.ts`, `components/story-frame.tsx`                   | 181   | Medium. Chrome at build time; one height per story.                                                                       |
| `plugin/dev.ts`, `routes.ts`, `preload.ts`, `server-api.ts`, `story-page.ts`      | 309   | Low.                                                                                                                      |
| `preview/`: CSF4 runtime, page script, `fn`, channel                              | 218   | Low, but it is not Storybook's CSF.                                                                                       |

## What is missing

- **Hot module replacement for the manager.** An edit to the core or an addon links again and reloads the page, about 0.2 s. **[V]**
- **A deploy-anywhere static build.** The linked files are relative now, but the pages are still rendered for Vite's `base`. **[V]**
- **An addon with a dependency of its own**, to check that the bundler takes a CommonJS package as it takes React. **[J]**, not tested.
- **A user's manager file that does something.** `.turbobook/manager.ts` is imported by the browser's entry, and a CSS file it imports lands in the stylesheet. There is no API yet for it to call, and the server does not import it. **[V]**
- **Most of CSF**: globals, loaders, `beforeEach`, deep parameter merging, testing-library in play functions, more than one renderer.
- **Controls for args the index cannot read** (anything that is not a literal).
- Tests and statuses, accessibility, viewport presets, resizable panels, search without JavaScript, MDX, composition.
- Windows paths are untested.

## What I would do next

1. Decide whether stories on a docs page stay frames. The heights now work, at the price of Chrome in the build. **[J]**
2. Cut the output folder: fewer pages per story, or one page per story with the panel loaded in. Both bend "the complete page for a URL". **[J]**
3. Ask Vite for a way to resolve a config as a production build whatever `NODE_ENV` says, or run the link in a process of its own. **[J]**
4. Replace the internal hook with a public entry to the component meta extractor. **[J]**
5. Preload the story's chunks from the manager page, to take the story from wave 3 to wave 2 on hosts that cache hashed files. **[J]**

## Screenshots

|              | Prototype                              | Current Storybook                     |
| ------------ | -------------------------------------- | ------------------------------------- |
| Story, light | ![](../../shots/proto-story-light.png) | ![](../../shots/real-story-light.png) |
| Story, dark  | ![](../../shots/proto-story-dark.png)  | ![](../../shots/real-story-dark.png)  |
| Docs, light  | ![](../../shots/proto-docs-light.png)  | ![](../../shots/real-docs-light.png)  |
| Docs, dark   | ![](../../shots/proto-docs-dark.png)   | ![](../../shots/real-docs-dark.png)   |

JavaScript disabled, static build: [deep story URL](../../shots/static-nojs-light.png), [dark](../../shots/static-nojs-dark.png), [docs](../../shots/static-docs-nojs-light.png), [canvas settings from the URL](../../shots/proto-toolbar-state-nojs.png). The hand-written docs page: [shots/proto-docs-handwritten.png](../../shots/proto-docs-handwritten.png).
