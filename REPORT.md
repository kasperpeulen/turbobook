# Report: a Storybook manager designed from scratch

Every statement is marked: **[V]** verified by running it, **[D]** read in docs or source, **[J]** my judgement.

Measured on an Apple M5 Pro with Chrome 158.0.8127.89, medians of 5 to 7 cold-cache runs. Other agents were using the machine, so read small differences as noise. The raw results are in `tools/results/`.

## What holds and what does not

| Design point | Verdict |
| -- | -- |
| Storybook is a Vite plugin | Holds. One `storybook()` line in the user's `vite.config.ts`; dev under `/__storybook/`, static build with `vite build --mode storybook`. **[V]** |
| The manager is a guest in its own environment | Holds, but an environment does not isolate by itself. Four leaks had to be closed by hand (below). **[V]** |
| React Router as a library, server rendering, server loaders | Holds. Clean hydration, redirects and errors travel in the data protocol. **[V]** |
| No shells with waterfalls | Holds for the manager: 2 request waves in dev and in the static build. The story page is a second document, so its scripts are wave 3. **[V]** |
| As little JavaScript as possible | 178 KB gzip against 1,165 KB today. 65 KB of it is the UI library. **[V]** |
| CSF4 only | Holds, with a runtime of my own (115 lines), not Storybook's. The index is read without running story files, so the server only knows args that are literals. **[V]** |
| A story is a page | Holds. `/preview/<id>?args=…` renders on its own, with nothing injected and no index. **[V]** |
| Addons contribute routes | Holds. Three addons, each a 6-line manifest, a server loader and a component. **[V]** |
| Props from React component meta | Holds, through an internal hook of the published `@storybook/react`. **[V]** |
| State without a sync engine | Holds for the three paths. The router's actions are not used: nothing in the prototype writes to the server through the router. **[V]** |
| A static build | Holds on a plain file server. The page no longer grows with the sidebar. The output folder does grow, with stories times panels. **[V]** |
| Docs in the manager | Holds, generated and hand-written. Frame heights needed a browser at build time. **[V]** |

### The guest: what an environment does not isolate

1. **Plugins are shared.** Every plugin runs in every environment unless it opts out. The plugin opts the host's plugins out of the manager's two environments in `configResolved`. Vite's docs say `applyToEnvironment` is called after `configResolved` because projects change plugins there. **[D]** With that, `@vitejs/plugin-react`'s "can't detect preamble" error is gone. **[V]**
2. **Top-level config is shared.** `@vitejs/plugin-react` turns Fast Refresh on through the top-level `oxc.jsx.refresh` and `jsxRefreshInclude`, and Vite's own transform applies them in every browser environment. An environment cannot override `oxc`. **[D]** Result: `$RefreshSig$ is not defined` in addon code, even with the plugin itself opted out. **[V]** A host's `jsxImportSource` would leak the same way. **[J]** The fix: the manager compiles its own TypeScript and JSX and names the result `.mjs`, the one script extension neither filter matches.
3. **On the server, bare imports skip plugins.** Vite's module runner resolves an external dependency with Node, from the importer's location, and falls back to the project root. An addon's `react/jsx-runtime` became the host's React 18, and React 19 refused its elements. **[V]** The fix: `react` and `react-dom` are not external in the server environment and resolve to a generated ES module over the core's own copy.
4. **The preview runtime lives in the Storybook package**, so in a build its `react` resolved to the manager's React 19 and the story page got two Reacts (React error 525). **[V]** The fix: its React is resolved from the host's root.

Also: Vite's dev server serves only its `client` environment. A second browser environment is served by the plugin under `/__storybook/@m/`, with every import URL rewritten to that prefix. The prebuilt core is not sent through Vite at all; it is served as files. **[V]**

The host page reports React 18.3.1; the manager runs 19.3.1. **[V]**

### No waterfalls, and JavaScript disabled

- Static build, deep URL: the manager is 1 document and then 16 requests in parallel. The story page is requested in that same second wave; its 5 files are wave 3. **[V]**
- Dev: 1 document, then 22 in parallel. The story page's 17 unbundled modules were 6 more waves; they are 1 now, because the story page gets a preload list too. **[V]**
- With JavaScript disabled the manager page is complete: 11 sidebar rows, the selection, 8 toolbar controls, both tabs, 5 control rows with their values (`label` is "Button", `primary` is True). 28.1 KB raw, 5.1 KB gzip. **[V]**
- **The canvas is blank without JavaScript.** The story is rendered in the browser. Rendering it on the server would mean running the user's components there. **[V]**
- Canvas settings (background, grid, zoom, viewport) are links, so they work without JavaScript in dev. **[V]**

## Flicker: first paint is final paint for story frames

**What the product owner saw.** On a docs page every frame started at 120 px and jumped to its real height when the story reported it.

**Before.** Static build, `/docs/example-button--docs`: 1 layout shift (0.019) on first load and again on reload; frames went 120,120,120,120 to 68,68,72,64. Dev: 2 shifts (0.047). Switching stories in the canvas: no blank frame in the static build, 15 to 32 ms of blank canvas per switch in dev. **[V]**

**Cause.** A page cannot know how tall a frame's content is before that content has rendered. And a new story is a new document, which starts blank.

**What changed.**

- **The server knows the height.** A browser measures each story once and the server puts the number in the page. The static build opens every story page in the system's Chrome and writes the heights down (`plugin/measure.ts`). In dev the story frames report them and the server keeps them in `node_modules/.cache/storybook/heights.json`.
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

| State | Dev | Static build | Against the advised table |
| -- | -- | -- | -- |
| Index, props, docs content | Server (loaders) | Files written by the build | Same |
| Selection | URL path, manager page | Same | Same |
| Args | URL `?args=`, manager page | Same | Same. The server gets no copy except when it renders a URL. |
| Canvas settings (globals) | URL `?bg=&grid=&zoom=&vp=&full=` | Same | Same |
| Open sidebar branches | Derived from the selected page: its sections and the branches that lead to it. What is opened or closed by hand on top of that is manager memory | Same | Same. The server needs no copy, and a reload returns to what the page implies. |
| Tag filter | URL `?tags=`, so the server renders the filtered tree | Same | Same |
| Search text | Manager memory | Same | Same |
| Recently opened pages | Local storage of the browser. Only shown once the search field has focus, so no first paint depends on it | Same | — |
| Action log, render report | Story page produces, manager memory consumes | Same | Same |
| Story heights | Story page produces, manager posts to the server, server keeps a file | Measured by the build | **Differs by mode.** It is the one piece the server needs before first paint. |
| Run state (tests, statuses) | Not built | Not built | — |

Session state was already owned by the manager page in both modes, so there was nothing to move. What is missing from the advice is the server's copy for agents. **[J]**

### The three paths

1. **From the UI.** Typing in a control changes the story without reloading its page. Key press to story paint: 12 to 24 ms median over several runs. **[V]** The control keeps what was typed; the URL is the store; the story page is told its next URL.
2. **From the server.** A story file added while the server runs shows in the sidebar after 283 ms, a rename after 76 ms, with no reload; the new story renders. **[V]** One event stream; on a message the client forgets its cached answers and the router revalidates.
3. **From the preview.** A click in the story is a row in the Actions panel; a play function runs. **[V]** The story page posts a message, the manager revalidates, and the panel's `clientLoader` reads the log.

### The checks

| Check | Dev | Static |
| -- | -- | -- |
| Typing 43 characters, 12 ms apart, with every answer from the server 200 ms late: a value jumps back | No | No |
| Requests made while typing | 0 | 0 |
| Requests made while changing background, zoom, grid and an arg | 0 | 0 |
| A URL with args, opened cold: story and control both show them, hydration errors | Both, 0 | Both, 0 |
| A story page opened on its own, with args: renders, errors | — | Renders, 0 |

All **[V]**. In the static build a URL with a query string hydrates at the URL the file was rendered for and then moves to the real one, so the story shows its own args for a moment first.

## Numbers

### Time until the story is painted (static build, cold cache)

| Scenario | Prototype | Current Storybook, measured again | Current, as given |
| -- | -- | -- | -- |
| Local | 67 ms | 288 ms | 259 ms |
| 4x CPU throttle | 277 ms | 1,248 ms | 1,023 ms |
| Fast 4G | 485 ms | 2,351 ms | 2,398 ms |
| Dev, local | 78 ms | not measured again | 426 ms |

Same harness for both (`tools/profile.mjs`), same session. **[V]** The manager's first contentful paint: 28 ms against 140 ms locally, 296 ms against 1,332 ms on Fast 4G. **[V]**

On Fast 4G the prototype is slower than the plain React page of the brief (230 ms) because the story page is a document inside a document: one more round trip, and it shares the line with the manager's scripts. **[J]**

### JavaScript

| For the deep URL, static build | Raw | Gzip | Files |
| -- | -- | -- | -- |
| React | 222.1 KB | 68.7 KB | 1 |
| Router | 95.4 KB | 31.4 KB | 1 |
| UI library (Base UI, Floating UI, tailwind-merge, icons) | 185.4 KB | 65.0 KB | 1 |
| Storybook and addons | 31.8 KB | 13.2 KB | 9 |
| **Manager total** | **534.6 KB** | **178.4 KB** | **12** |
| Current Storybook manager, measured again | 4,596 KB | 1,165 KB | 49 |

| The preview | Transfer | Decoded | Requests |
| -- | -- | -- | -- |
| Prototype, a story page | 49 KB | 141 KB | 5 |
| Current Storybook, a story | 883 KB | 2,923 KB | 17 |
| Current Storybook, a docs page (addon-docs) | 698 KB | 2,278 KB | 14 |
| Prototype, a docs page with 4 story frames | 53 KB | 565 KB | 20 |

All **[V]**. The story page is React 18, the story file and a 115-line runtime.

### 2,000 stories (200 components, 10 sections, 2 panels)

| | |
| -- | -- |
| A story page of the manager | 60.6 KB raw, 7.6 KB gzip (the spikes: 280 to 630 KB) |
| A docs page | 55.1 KB raw, 6.5 KB gzip |
| The full sidebar, fetched once next to the scripts | 115.7 KB raw, 8.5 KB gzip |
| Build time, 3 runs | 33.0 to 35.8 s: rendering 8 to 9 s, measuring heights 23 to 25 s, bundling 0.1 to 2.3 s |
| Output | 279 MB in 16,622 files: 4,200 pages, 2,000 story pages, 2,001 redirects, 8,202 data files |

All **[V]**. The page carries only the 221 sidebar rows that are open on it; the rest arrives in parallel and replaces them without a visible change.

**The sidebar at this size** (static build, `tools/sidebar-scale.mjs`, results in `tools/results/sidebar-scale-2000.json`). A deep URL paints with the selected row in the middle of the tree, also with JavaScript off: the scroll position is CSS (`scroll-initial-target`), and nothing in the sidebar moves after the first paint. The tree is not virtualized: a row is one element, and opening all 2,410 rows takes 40 to 70 ms from key press to paint. A key in the search field takes one frame; previous and next story 12 to 37 ms. **[V]**

**The output folder is the real cost.** Every story times every panel is a complete page. With 10 panels this project would be about 1.2 GB. **[J]**

### A docs page with 24 stories

| | Static | Dev |
| -- | -- | -- |
| Article visible | 56 ms | 56 ms |
| Stories in view painted | 89 ms | 160 ms |
| Frames loaded on load (native `loading="lazy"`) | 12 of 24 | 12 of 24 |
| JavaScript heap on load, then with all 24 frames | 15.4 MB, 19.3 MB | 20.4 MB, 29.0 MB |
| Heap per frame | 0.3 MB | 0.7 MB |

All **[V]**. I chose a fresh document per story and the browser's own lazy loading, with no pool and no reuse: at 141 KB of decoded script per frame there is nothing worth pooling, and every frame keeps its own URL, args and listeners. **[J]** Against 18 MB of decoded script per frame in the team's spike.

## The glue

About 2,000 lines, without the UI components, the routes and the addons.

| Piece | Lines | How fragile |
| -- | -- | -- |
| `plugin/index.ts`: environments, isolation, resolution | 243 | **High.** The `.mjs` naming depends on the filters of Vite's transform and of plugin-react. The host-plugin opt-out depends on plugin identity. |
| `plugin/modules.ts`: serving a second browser environment, preload list | 81 | **High.** Depends on how Vite writes module URLs and on a made-up `sbcore://` scheme that Vite leaves alone. |
| `packages/component-meta`: the extractor | 59 | **High.** An internal hook of the published `@storybook/react` preset, switched on by faking a feature flag. |
| `plugin/build.ts`: the static build | 179 | Medium. A second Vite server renders the pages; a module-level variable tells its plugin instance the base path. Uses the static handler's private `match`. |
| `plugin/story-index.ts`, `markdown.ts`: reading CSF4 and docs as data | 316 | Medium. Only literal args, one meta per file. |
| `manager/client.tsx`, `server.tsx`: data protocol, answer cache, hydration | 248 | Medium. Relies on `loader.hydrate` rendering with the page's data while it loads, which I read in the router's source. |
| `plugin/heights.ts`, `measure.ts`, `components/story-frame.tsx` | 181 | Medium. Chrome at build time; one height per story. |
| `scripts/prebuild.ts`: the publish-time build | 113 | Medium. ES module facades over React's CommonJS; chunk groups. |
| `plugin/dev.ts`, `routes.ts`, `server-api.ts`, `story-page.ts` | 290 | Low. |
| `preview/`: CSF4 runtime, page script, `fn`, channel | 218 | Low, but it is not Storybook's CSF. |

## What is missing

- **Hot module replacement for the manager.** An addon edit reloads the page. **[V]**
- **A deploy-anywhere static build.** The build is tied to Vite's `base`. **[V]**
- **CSS for third-party addons.** The stylesheet is built at publish time and only knows the three first-party addons. **[D]**
- **Dependencies of addons.** The manager environment has no dependency optimizer, so an addon with a CommonJS dependency will not load in dev. **[J]**, not tested.
- **Most of CSF**: globals, loaders, `beforeEach`, deep parameter merging, testing-library in play functions, more than one renderer.
- **Controls for args the index cannot read** (anything that is not a literal).
- Tests and statuses, accessibility, viewport presets, resizable panels, search without JavaScript, MDX, composition.
- Windows paths are untested.

## What I would do next

1. Decide whether stories on a docs page stay frames. The heights now work, at the price of Chrome in the build. **[J]**
2. Cut the output folder: fewer pages per story, or one page per story with the panel loaded in. Both bend "the complete page for a URL". **[J]**
3. Ask Vite for per-environment transform options. Two of the four leaks exist only because `oxc` is global. **[J]**
4. Replace the internal hook with a public entry to the component meta extractor. **[J]**
5. Preload the story's chunks from the manager page, to take the story from wave 3 to wave 2 on hosts that cache hashed files. **[J]**

## Screenshots

| | Prototype | Current Storybook |
| -- | -- | -- |
| Story, light | ![](shots/proto-story-light.png) | ![](shots/real-story-light.png) |
| Story, dark | ![](shots/proto-story-dark.png) | ![](shots/real-story-dark.png) |
| Docs, light | ![](shots/proto-docs-light.png) | ![](shots/real-docs-light.png) |
| Docs, dark | ![](shots/proto-docs-dark.png) | ![](shots/real-docs-dark.png) |

JavaScript disabled, static build: [deep story URL](shots/static-nojs-light.png), [dark](shots/static-nojs-dark.png), [docs](shots/static-docs-nojs-light.png), [canvas settings from the URL](shots/proto-toolbar-state-nojs.png). The hand-written docs page: [shots/proto-docs-handwritten.png](shots/proto-docs-handwritten.png).
