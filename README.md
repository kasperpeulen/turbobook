# Storybook from scratch

A prototype of what Storybook could look like if it were designed today. It is a design exploration, not planned work: its value is what it proves and what it costs. The findings are in [REPORT.md](REPORT.md).

The design in one paragraph: Storybook is a Vite plugin in the user's own `vite.config.ts`. The manager is served by their dev server under `/__storybook/`, with its own React and its own router. It is linked on the user's machine as one graph: the core, the addons and the user's manager file go through one Vite build with a config of the plugin's own, so an addon is plain imports. The server answers every URL with the complete page for that URL. A story is a page of its own, shown in a frame. The manager's data is a JSON API: its endpoints are routes of a Hono app, its pages are routes of TanStack Router whose loaders ask that API, and TanStack Query keeps the answers. An addon brings a server file with endpoints, and one file per panel or page.

## Where it is going

The prototype is being moved to version 2 of its architecture. Read these two before you build anything:

- [ARCHITECTURE.md](ARCHITECTURE.md): the runtimes, what crosses between them and why, and who owns which files.
- [packages/sb/src/shared/contracts.ts](packages/sb/src/shared/contracts.ts): the same as code. Everything that crosses a runtime boundary is typed there: page state and both URL formats, the story page protocol, reports, the index and a prepared story, the change signal, what an endpoint is handed, and what an addon declares. How the manager reads the server is not a shape of our own, so it is not in that file: see [The manager's data](#the-managers-data). The file was corrected after two reviews; section 9 of the architecture lists every decision.

Import the contracts as `sb/contracts`, in the plugin, the manager, the story page and an addon alike. The file has no imports, so it pulls no runtime's code into another. `pnpm test` runs its checks. The code on `main` does not use these shapes everywhere yet: each piece adopts them as it is rebuilt.

## Run it

Node 24 and pnpm. System Chrome is used by the checks, and by the dev server and the static build to run every story once (see [Reports](#reports-what-a-story-says-once-it-has-run)).

```sh
pnpm install
pnpm dev                      # http://localhost:6700/__storybook/  (the host app is at /)
pnpm build                    # the static build, into host/storybook-static
pnpm serve                    # serves it on http://localhost:6701/ with a plain file server
```

To keep servers running after the shell is gone, use `tools/dev.sh` and `tools/static.sh` instead: they start detached, on all interfaces, and restart what already runs.

**Working in a second checkout?** Give it its own ports: `PORT=6710 pnpm dev`, `STATIC_PORT=6711 pnpm serve`, and the same variables for the two scripts. Ports 6700 and 6701 belong to the main checkout.

Things that will bite you otherwise:

- **A change in `packages/sb/src/manager` or in an addon's source needs nothing.** The dev server links the manager again (about 0.2 s) and reloads the page. There is no build step to run and no `dist` folder. A link that fails is printed in the terminal and the page stays as it was.
- **After a change to what is linked, restart the dev server**: the list of addons, an `addon.ts`, adding or removing `.storybook/manager.*`.
- The dev server's memory grows with every link (about 2 GB after 200 saves). Restart it now and then when you work on the manager all day.
- **After a change in `packages/sb/plugin`, restart the dev server.** Vite does not watch the plugin.
- **After a static build, restart the file server** (`tools/static.sh`). It reads the list of files once.
- Only one dev server per checkout: Vite refuses a second one for the same project. The two scripts keep their pid files in the checkout, so they never stop another worktree's server.
- **Icons are `@storybook/icons`, drawn on a 14 px grid.** `shadcn add` writes Lucide imports (it has no setting for this set): swap them for Storybook's names, as in `components/ui/dropdown-menu.tsx`.

## What is where

| Path | What |
| -- | -- |
| `host/` | The user's app: Vite 8, React 18.3.1, `@vitejs/plugin-react`. `storybook()` is one line in its `vite.config.ts`. Stories are CSF4. |
| `packages/sb/plugin/` | The Vite plugin: the link of the manager (`link.ts`), dev middleware, story index, static build, and the reports (`collector.ts`, `revisions.ts`, `reports.ts`, `signal.ts`). Runs on the user's machine. |
| `packages/sb/src/manager/` | The manager core: React 19, TanStack Router and TanStack Query as libraries, shadcn/ui on Base UI. Plain source with normal dependencies; linked by `plugin/link.ts`. `router.tsx` is the route table, `read.ts` the typed client, `server.tsx` and `client.tsx` the two sides. |
| `packages/sb/src/server/api.ts` | The JSON API: the core's endpoints, and what an addon's server file imports as `sb/server`. A Hono app. See [The manager's data](#the-managers-data). |
| `packages/sb/src/manager/components/sidebar/` | The sidebar's parts: the tree, the search, the tag filter, the settings menu. `shared/tree.ts` holds what the server and the browser both do with the rows. |
| `packages/sb/src/manager/shortcuts.ts` | The keyboard shortcuts: one table, one key listener. A component supplies what its shortcuts do. |
| `packages/sb/src/manager/layout.ts` | The layout a browser remembers. See "The shell" below. |
| `packages/sb/src/preview/` | The story page: its script and what it says to its host, CSF4 and its lifecycle, how React shows a story, and what a play function tests with. See [The story page](#the-story-page) and [A play function is a test](#a-play-function-is-a-test). |
| `packages/addon-controls`, `addon-actions`, `addon-docs` | Addons. Each is an `addon.ts` (a manifest, read in Node), a server file with its endpoints where it has any, and one file per panel or page with its loader and its component. They import `react`, `sb/manager` and `sb/server`, and are linked with the core. |
| `packages/addon-outline` | An addon that is a tool: one declaration for the toolbar, and a decorator for the story page. |
| `outside-addon/` | An addon that is not a workspace package: no `package.json`, no dependencies, no build, its own CSS file. It proves the addon contract. |
| `packages/component-meta/` | The seam around Storybook's own React component meta extractor. |
| `real/` | The real Storybook over the host's story files: the other side of `pnpm compare`. |
| `tools/` | Measurements: `measure.mjs`, `profile.mjs`, `shift.mjs`, `docs-measure.mjs`, `e2e.mjs`, `state-checks.mjs`, `sidebar-checks.mjs`, `shell-checks.mjs`, `sidebar-scale.mjs`, `outside-addon.mjs`, `link-time.mjs`, `save-to-seen.mjs`, `generate.mjs`. The UI comparison: `compare.mjs`, `screens.mjs`. |

## The manager's data

The manager reads the server through a JSON API. Three libraries do the work, each as it comes:

- **Hono for the endpoints.** An endpoint is a route of a Hono app, and its path is its address: `<base>/api/story/<id>.json`. The dev server answers it, and a static build writes every `GET` as a file at the same address. So the manager, `curl` and an agent read the same thing in the same way, with a server or without one. An address is a path and never a query: a file server ignores a query.
- **TanStack Router for the pages.** The server and the browser make the same router from the same route table (`src/manager/router.tsx`). A route's loader is ordinary code that runs on both sides: on the server it asks the API inside the same process, in the browser it fetches.
- **TanStack Query for the answers.** A loader makes sure an answer is there (`queryClient.fetchQuery(…)`) and a component reads it (`useSuspenseQuery(…)`), both with the same words, so it is fetched once however many ask. The answers a page was rendered from travel inside the page: the browser starts with them and fetches nothing again. An answer is kept until the server says it changed.

One function ties them together, `read(endpoint, args)` in `src/manager/read.ts`: a call of the typed client, as query options. The key of a read is its address.

```ts
const story = (storyId: string) => read(api().story[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) => context.queryClient.fetchQuery(story(params.storyId));

export default function StoryRoute() {
  const { storyId } = useParams();
  const { data } = useSuspenseQuery(story(storyId)); // typed by the endpoint
}
```

**It is typed from the endpoint to the component.** `api<typeof app>()` is Hono's own client, typed by the routes of an app, so nothing is asserted between the two. A wrong address, a wrong parameter and a wrong field of an answer do not compile, in the core and in an addon:

```
read(api<typeof server>().controlz[':storyId'], …)
  Property 'controlz' does not exist on type '{ controls: { ":storyId": ClientRequest<…> } }'. Did you mean 'controls'?
read(api<typeof server>().controls[':storyId'], { param: { storyID } })
  'storyID' does not exist in type '{ storyId: string; }'. Did you mean to write 'storyId'?
useSuspenseQuery(controls(storyId)).data.rowz
  Property 'rowz' does not exist on type '{ props: …; rows: …; args: … }'.
```

**The addresses.** Each is a `GET` under `<base>/api/`, served by the dev server and written as a file by a static build:

| Address | Answer | Changes with |
| -- | -- | -- |
| `sidebar.json` | Every row of the sidebar, in reading order: `[id, name, type, depth, tags?]` | `index` |
| `statuses.json` | The status of every story that has one | `statuses`, `index` |
| `declared.json` | What is declared in Node: the toolbar's tools and the initial globals | nothing, until the server starts again |
| `story/<story id>.json` | A story: its entry in the index, its revision, and what its last run reported about it (`prepared`, `status`) | `story:<id>`, `index` |
| `controls/<story id>.json` | The Controls addon: the rows of the table, the story's own args, the component's props | `story:<id>`, `component:<file>`, `index` |
| `docs/<docs id>.json` | The Docs addon: the article of a docs page, as data | `index`, every story on the page, `component:<file>` |
| `file/<story id>.json` | The addon outside the workspace: where a story comes from | `index` |

What is not there answers `404` with `{ "message": "There is no story …" }`, and the route that asked shows the message where its page would be. A file server has no such words: there the route says which address has no answer.

**A page carries the answers it shows, with one exception.** The sidebar's rows would make every page grow with the number of stories. So a page from the server has the rows it shows (what its tag filter leaves, and of that what is open), and tells the browser to fetch `sidebar.json` next to its scripts. That is the one request for data on a page load.

**When something changes** in dev, the server's change signal names the answers that were computed from it, by their addresses (see [Reports](#reports-what-a-story-says-once-it-has-run)). The manager asks again for the ones it holds and for nothing else: a story file that is saved asks again for that story and its panel, a status that changes for `statuses.json`. The loaders of the open page run again with it, so a story that was removed becomes its page's message, and a page that had nothing to show (a story file did not parse when the server started) shows itself once the file is right, without a reload.

**Not there:** a write. Nothing in the manager changes the server yet. It would be a `.post()` route of the same app, called through the same client, and a static build leaves it out.

### What an addon author writes

A manifest that Node reads, one server file with the addon's endpoints, and one file per panel or page:

```ts
// addon.ts
export default {
  server: './src/api.ts',
  panels: [{ path: 'controls', title: 'Controls', route: './src/panel.tsx' }],
} satisfies Addon;
```

```ts
// src/api.ts: Node. The path is the address: <base>/api/controls/<story id>.json
import { createApi, everyStory, missing } from 'sb/server';

export default createApi().get('/controls/:storyId', everyStory, async (c) => {
  const story = await c.var.sb.story(c.req.param('storyId'));
  if (!story) return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
  const component = story.component && (await c.var.sb.component(story.component));
  return c.json({ ...controlsOf(component?.props ?? [], story.prepared), props: component?.props ?? [] });
});
```

```tsx
// src/panel.tsx: the manager, on the server and in the browser
import { api, read, useParams, useSuspenseQuery, type LoaderArgs } from 'sb/manager';
import type server from './api.ts';

const controls = (storyId: string) => read(api<typeof server>().controls[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) => context.queryClient.fetchQuery(controls(params.storyId));

export default function ControlsPanel() {
  const { storyId } = useParams();
  const { data } = useSuspenseQuery(controls(storyId));
  return <ControlsTable rows={data.rows} … />;
}
```

- **`c.var.sb`** is Storybook's own data: the index, a story with what its last run reported, a component's meta.
- **Chain the routes** (`createApi().get(…).get(…)`): the type of the chain is what the client reads.
- **A route with a parameter says which ids there are**, so a static build can write its answers: `everyStory` for `:storyId`, `everyDocsPage` for `:docsId`, Hono's `ssgParams` for anything else. A build stops when a page asked for an answer that no file was written for.
- **An addon starts its paths with its own name.** Its routes are served next to the core's and those of every other addon, and the server does not start when two answer at the same address.
- **A page** is the same with `pages: [{ path: 'docs/$docsId', route: './src/docs.tsx' }]`.
- **A panel can read the core's answers** with `api()`: the Actions panel reads `story/<id>.json`, which the story's page has asked for already, so it costs no request and has no server file.
- **A loader's return value is not kept.** A component reads the same answers from the cache. An answer a component reads and no loader asked for is fetched after the page has come to life: the dev server warns about such a page, and a static build stops on it.
- **The parameters of a path are text**: `params.storyId` in a loader, `useParams().storyId` in a component. The router learns an addon's routes when it runs, so it cannot check their names.
- An addon needs none of this: `packages/addon-outline` is a tool in its manifest and nothing else.

### What is still ours

The story page and its protocol, the session, the reports and the server's browser, and the link that builds the manager are Storybook's own, as before. Of the manager's data, this is what is not a library: `read()` and the client's base (`src/manager/read.ts`), the route table from the addons (`src/manager/router.tsx`, `plugin/routes.ts`), the two entries (`client.tsx`, `server.tsx`), and the change signal (`plugin/signal.ts`).

## The shell

Sidebar, toolbar, canvas and addon panel. The toolbar is above every page: a story, a docs page, a settings page, an addon's page, an error. The sidebar and the panel can be dragged to another size, the panel sits at the bottom or at the right, and each part can be hidden (`alt S`, `alt A`, `alt T`; `alt D` moves the panel, `alt F` is full screen: sidebar and panel both hidden).

- **What a browser remembers is on `<html>`**, as `data-` attributes and CSS variables, and the stylesheet does the rest. A script in the head puts it there from local storage (`sb:layout`) before the first paint. React never renders it: the server's HTML is the same for everyone, and a button that depends on the layout exists once per state, with the stylesheet showing the one that fits (the `nav-hidden:`, `panel-right:` and `full:` variants, and `panel-away:` and `on-canvas:` for a button that depends on what the page has).
- **Below 600 px the sidebar and the panel are drawers.** They are the same two elements, laid out by the stylesheet as sheets that slide up over a dimmed page; from 600 px up (`wide:`) as part of the page. Which drawer is open is one more attribute on `<html>` (`data-drawer`), not remembered. They are deliberately not native popovers: the UI library's menus and tooltips are portaled to `<body>`, and would open underneath an element in the top layer.
- **Every route shows its own problem** (`components/error-page.tsx`). A story that does not exist, a panel that throws, a loader that fails: the problem takes the place of the part that has it. What the server says is not there (a 404 of the API) is a headline in its own words; a failure is the error under one. A part that throws while the server renders it is left to the browser, which shows the error in its place once the page has come to life. A static build stops on any of them, and names the page, instead of writing the error into it.
- **A story file that is broken** shows its error on the story's own page, in the canvas. The index stays as it last was until every story file can be read again, so the sidebar keeps working while a file is being edited.
- **Shortcuts** are a list of plain data in `shortcuts.ts`. The component that owns the state supplies the action with `useShortcuts`; the root route has the one key listener.

## The sidebar tree

`components/sidebar/tree.tsx` and its part of `sidebar.css`. The rules for which rows a page shows are in `shared/tree.ts`, and are tested on their own (`shared/tree.test.ts`).

- **A row is one element**: a link (a page) or a button (a branch). Its icon, chevron and guide lines are CSS, and its indent is a number it carries (`--depth`), so any depth is indented.
- **To a screen reader it is a tree** (`role="tree"`, rows are `treeitem`): a row has a level and a place among the rows under the same branch ("2 of 5"), a branch is open or closed, a page is selected or not. One row is a stop for the Tab key; the arrow keys, Home and End walk the rows, right and left open and close or step in and out, Enter and the space bar open a page. A check finds a row as `getByRole('treeitem', { name })`.
- **A page arrives with its selected row in the middle of the tree**, in every browser, and nothing moves afterwards. A script at the end of the tree's HTML does it, from the first layout and before the first paint (see `PLACE` in `tree.tsx`), and a `<link rel="expect" blocking="render">` in the head keeps a page that arrives in pieces from being painted before that script is there. It does not wait for the manager's JavaScript; with JavaScript switched off the tree stays at its top. CSS has a property for this, `scroll-initial-target`, but only Chromium knows it.

## The toolbar

One strip, drawn once by the root route, from one list that the server has: the answer at `api/declared.json`, which the root's loader asks for. So it is in the HTML of every page, in dev and in a static build, and nothing is added to it after the first paint.

**A tool is something in the toolbar that sets a global** (the contract's `Tool`). Without `items` it is a switch: the global is on or off, and off unless the project's `initialGlobals` say otherwise. With `items` it is a menu, and choosing an item sets the global to that item's value. The toolbar draws both from the declaration alone, so a tool has no code in the manager. The story reads the global.

The list is, in this order:

| Whose | Declared in | Today |
| -- | -- | -- |
| Built in | `packages/sb/plugin/declared.ts` | zoom, grid, background, viewport |
| An addon's | `tools` in its `addon.ts` | outline (`packages/addon-outline`) |
| The project's | `tools` in the plugin's options | the theme menu of `host/` |

A tool for a global that already has one takes its place: a project gives `background` its own colours by declaring it again.

A project's menu, and the decorator that reads it:

```ts
// vite.config.ts
storybook({
  tools: [
    {
      global: 'theme',
      title: 'Theme',
      icon: 'paintbrush',
      dynamicTitle: true,
      items: [
        { value: 'light', title: 'Light', icon: 'sun' },
        { value: 'dark', title: 'Dark', icon: 'moon' },
      ],
    },
  ],
  initialGlobals: { theme: 'light' },
});
```

```tsx
// .storybook/preview.tsx
export default definePreview({
  decorators: [
    (Story, { globals }) => (
      <div className={`theme theme-${globals.theme}`}>
        <Story />
      </div>
    ),
  ],
});
```

An addon's tool is the same shape, in its manifest. Its other half is a decorator that the project's preview file imports:

```ts
// addon.ts
export default {
  tools: [{ global: 'outline', title: 'Outline', icon: 'outline' }],
} satisfies Addon;
```

How it fits together:

- **Tools are declared in Node**, because the server renders the toolbar and cannot run the preview file. After a change to an `addon.ts`, restart the dev server; Vite restarts by itself for `vite.config.ts`.
- **The value of an item is what its reader needs.** A background's value is the colour, a viewport's is `{ width, height }`. So nobody keeps a list of names on the other side, and a shared link says the size itself.
- **Who reads a built-in global.** The story page paints `grid` and `background` itself (`src/preview/globals.ts`), so a frame in the canvas, a frame on a docs page and the story opened alone show the same. `viewport` and `zoom` are about the frame and not about what is in it: the canvas reads those two and hands them to the stylesheet. On a docs page they change nothing yet.
- **`initialGlobals` is what a global is while the session does not hold it.** The toolbar has them from the server. The story page imports them (`virtual:sb/globals`, written by the plugin from its options), so a story opened alone starts with them too. What a tool sets is held, in the session and in both URLs, only where it differs from them, as with args: choosing the project's own value takes the global out. A menu in which no item is the project's own value (background, viewport) has "Reset" for that.
- **An icon is a name** of `src/manager/components/icons.ts`. A name it does not know shows the tool's title.
- **Two buttons are not tools**: "Reload story" and "Open the story page in a new tab". They are about the frame of the page that is open, so the toolbar has them where there is a canvas. They are at the right, with the layout's buttons, so a tool is in the same place on every page.

Not there: a tool's shortcut (`keys`), a tool that is locked because the story sets its global itself, globals of one story, zoom in and out by steps, and the size fields of the viewport.

## Check it

```sh
pnpm typecheck
pnpm test                                            # the contracts, revisions, the report store, the change signal, argTypes, the rules of the sidebar tree: no browser needed
pnpm check                                           # against the dev server: the three ways state changes, the state checks, the sidebar checks, the shell checks, the addon from outside, the story page
pnpm check:static                                    # the same against the static build that `pnpm serve` serves, as far as it needs no server
node tools/reports-check.mjs http://localhost:6700/__storybook   # values in the first HTML, a save reaches exactly its stories, a dropped connection
node tools/e2e.mjs http://localhost:6701 --static    # the same without a server
node tools/state-checks.mjs http://localhost:6701 --static
node tools/shell-checks.mjs http://localhost:6700/__storybook     # the shell: remembered layout before the JavaScript, shortcuts, drags, drawers (add --static for the build)
node tools/outside-addon.mjs http://localhost:6701
node tools/shift.mjs http://localhost:6701 static    # layout shifts on a docs page, blank frames on a story switch
node tools/sidebar-checks.mjs http://localhost:6700/__storybook   # the first paint, what the tree says to a screen reader, its keys, shortcuts (also from inside a story), search, tag filter, typing in a control, settings pages
node tools/sidebar-checks.mjs http://localhost:6701 --browser webkit   # the same in another engine (also `firefox`)
node tools/controls-check.mjs http://localhost:6701   # every control of the Controls panel, used against the story it changes
node tools/session-check.mjs http://localhost:6701 --static   # args per story, globals, and both URLs against the contract's URL functions
node tools/story-page.mjs http://localhost:6700/__storybook   # the story page and its protocol: alone, play functions that test, in the manager, hot updates (--static for the build, --browser webkit, --no-navigation, --only alone,play,manager,hot)
node tools/toolbar-check.mjs http://localhost:6701 --static   # the toolbar on every page before any script ran, and every tool against the story, the session and both URLs
```

`pnpm test` is Node's own runner over `packages/**/*.test.ts`. Node strips the types and knows no JSX, so it can test what has no `.tsx` in its imports (`src/shared`, most of `plugin`): a test that imports a `.tsx` module fails, and a `*.test.tsx` is not found at all. Tests of components need a runner that is not here yet.

The sidebar checks work out what the tree should show from the story index, so adding a story to `host/` does not break them. They run in system Chrome, or with `--browser` in Playwright's WebKit or Firefox (`pnpm exec playwright-core install webkit firefox`).

`pnpm typecheck` covers the core and the addons, the one outside the workspace too: the paths in `packages/sb/tsconfig.json` are how that folder finds `sb` and `react`. `pnpm check` takes `PORT` and runs the controls, session and toolbar checks too. The scripts print JSON; `problems` and `failed` should be empty, `jumpedBack` false, and `shift.mjs` should report no layout shifts and no blank periods.

## Controls

`packages/addon-controls` in four parts, so that what it shows is separate from how it is wired:

| File | What |
| -- | -- |
| `src/rows.ts` | Props, argTypes and args in, rows out. Runs on the server; plain data. |
| `src/controls.tsx` | One component per control type: a value in, the next value out. |
| `src/table.tsx` | The table: sections, conditional rows, the three widths. Knows nothing of the router. |
| `src/api.ts` | The endpoint: `controls/<story id>.json` answers with the rows. |
| `src/panel.tsx` | The wiring: the rows the endpoint answered with, and the args and globals of the session. |

`host/src/stories/EventCard.stories.tsx` has a prop for every control type and every way to arrange a row.

## The session

`packages/sb/src/manager/session.ts` is what the tab holds: the globals, and for every story the args that replace its own (the contract's `SessionState`).

- **It lives in the tab's memory**, so a control and the story follow a change at once.
- **The URL of the page that is open says the same**, 300 ms after the last change: `?args=…&globals=…`, in the contract's encoding (JSON, plus `{"$date": …}` and `{"$undefined": true}` for what JSON cannot say). A browser lets a page write its URL only so often, and a slider changes sixty times a second.
- **The URL is read when the router arrives somewhere**: a page that was just loaded, a link, back and forward. So a link is the whole state and the server renders the page from it. A URL that says what the last one said (another panel, another tag filter) changes nothing.
- **A link to a story carries the args that story has**, so going to another story and back keeps them. `useLinkSearch()` gives the query of such a link; the sidebar builds its links with it. Globals travel to every page. Whoever makes links renders along with everything a link can say except the args of the open story: typing in a control does not render the sidebar, and its link to the open story follows with the URL.
- **A story frame reads `usePageState(storyId)`**: the globals and that story's args. Its URL is the contract's `storyPageUrl`, and the story page reads it back with `parseStoryPageUrl`. A decorator, `render` and `play` get `globals` in their context; a row or an arg with `if: { global }` follows them.

For an addon: `useArgs(storyId)` is `[args, setArgs(patch), resetArgs(names?)]`, `useGlobal(key)` is `[value, setGlobal]`, `useGlobals()` is every global as a story sees it, `useSession()` is what the session itself holds. A global's value is the project's own (`initialGlobals`) while the session does not hold it, and setting it to that value, or to `undefined`, takes it out. The toolbar's tools set globals this way. The session is gone when the page is loaded again, except for what the URL holds.

## The story page

A story is a page: `<base>/preview/<story id>/?args=…&globals=…`. Its URL is its whole input, and section 3 of the contracts is its protocol. What is where:

| File | What |
| -- | -- |
| `packages/sb/src/preview/page.ts` | The page's script: reads the URL, takes the navigations its host marks, runs a story from its first report to its last. |
| `src/preview/channel.ts` | Everything the page says, as one `postMessage` to its host: reports, proposals, keys. |
| `src/preview/api.ts` | What story code imports as `sb/preview`: `updateArgs`, `updateGlobals`, `showStory`, and `channel` for an addon's preview half. |
| `src/preview/csf.ts`, `react.tsx` | What a CSF4 story is made of (its preview, its meta, itself) and its lifecycle; how React shows one. `csf.test.ts` holds the rules. |
| `src/preview/play.ts`, `expect.ts`, `where.ts`, `takes-mount.ts` | What a story does once it can be shown: its play function with `canvas`, `userEvent`, `expect`, `step` and `mount`, then `afterEach`, each call reported as a step. Only a story that plays loads these. |
| `src/preview/test.ts` | What story code imports as `sb/test`: `fn()`, a spy. |
| `src/preview/fail.js` | The page's first script, inline: it reports what fails before the page's own script runs. |
| `src/shared/navigate.ts` | The way down, for any host: `showPage(window, url)` and `rerunPage(window, url)`. |
| `plugin/story-page.ts` | Serves the page and, next to it, `entry.js`, whose default export is the story. In dev that is a module of the user's Vite; a static build writes both as files. |
| `src/manager/components/story-frame.tsx` | The one frame, for the canvas and for docs. |
| `src/manager/reports.ts` | What the story pages of this tab reported: `useReport(def, storyId)` for a fact, `useStream(def, storyId)` for a log. |

**A frame is not tied to a story.** It is created with its first URL and lives on. Another story, other args and other globals are all a navigation of the page inside it, which that page takes without loading again. When it cannot, the browser loads a fresh page, and that works too: the page is broken or still loading, it is on another origin, the browser has no Navigation API, the story has `parameters.isolate`, or the story before it has not stopped 100 ms after it was told to (a play function in a long wait). The canvas is one such frame. On a docs page the frames are a pool by their keys: the nth frame of one page is the nth of the next.

**While the next story is on its way, the one before it stays on the page**, so the canvas is never empty. It takes no input in that time (`inert`), and what it still asks for or throws is not taken for the next story's.

**One run of a story** reports `core/render` `loading`, then `core/prepared` (the story's real args, argTypes, parameters, tags and globals) and `core/project` (what only the preview file knows), then `rendered` and `core/height`, then `played`. Every run that does not fail ends with `played`, with or without a play function, so a host waits for one phase. A failure is `failed` with `status: 'error'` and the error, which the page also shows. A play function or an `afterEach` that fails is `failed` with `during: 'play'`: it is the story's test that failed. Without `during` the story itself failed: it did not load, it threw while rendering, or it threw something nobody caught. A story that got as far as the page stays there, with the error under it; otherwise the error is where the story would be. A run that failed is over: a play function that is still running stops at its next step. Other args or globals for the same story are shown again and are not a run: the component keeps its state and play does not run again. That also holds after a play function failed, since the story is still there. A run that left nothing on the page (it did not load, or it threw while rendering, also later) runs again with its next state.

**What a story can ask.** `updateArgs({ name })` and `updateGlobals({ theme })` change the session, and `showStory(id)` goes to another story with an entry in the history. The page shows what it asked for at once and the host's navigation follows: an input that shows an arg would otherwise lose keys while the answer is on its way. Args cross whole, as the contracts say, built from the state the page has. That state can be one gap behind the session, so a proposal sent within 66 ms of a change to another arg in the manager undoes that change (`tools/story-proposals.mjs` shows it). Without a host (the page opened alone) the page navigates itself, and Back returns to the story before a link.

**A story file that is deleted** is not taken away from a page that has it loaded: Vite would have the page import the file again, which can only fail, so the plugin stops that update. The index and the sidebar follow as for any change.

**The lifecycle is Storybook's own**, from `composeStory` and `prepareStory`:

| Taken | Left out |
| -- | -- |
| Args replace each other from preview to meta to story; parameters and argTypes merge all the way down | `mount(<Other />)`: a play function shows the story, not something else |
| Tags, with `!tag` to take one away; the last word counts | `waitFor`: a `findBy` query waits for an element, nothing waits for another condition yet |
| Globals: the project's `initialGlobals`, then the page's, then the story's own on top | A decorator that calls `Story({ args })` with other args |
| `argTypes.mapping` (of a list, every item) and `if`, applied in the story page | Story hooks outside React (`useArgs`, `useEffect` of the preview API): `updateArgs` is a plain function |
| Loaders: level after level, the loaders of one level together, into `loaded` | `story.test()`, `preview.type()`, `runStep` as an annotation |
| `beforeEach`: in order, and what each returns runs, last first, before the next story starts | `argsEnhancers`, `argTypesEnhancers` (the server merges argTypes with component meta) |
| Decorators: the story's own closest to the component | `spyOn`, and mocking a module |
| `play` with `canvas` (Testing Library, bound to the story), `userEvent`, `expect`, `step`, `mount`, and an `abortSignal` | |
| `mount`: a play function that takes it in its parameter runs before the story is shown, and shows it itself | |
| `afterEach`: after the play function, the story's own first, every hook also after one that threw. Unlike Storybook's, also after a play function that failed | |
| A story that changes ends the run before it: every tool of the play context throws from then on | |

**In dev** `entry.js` accepts its own hot updates. An edit to the story's file or to the preview file runs the story again in place. An edit to a component under it is Fast Refresh: shown again, not a run. An edit to the file of a story that is not on screen is there when that story is shown. A file that does not load fails the run with Vite's reason, and runs again once it is fixed.

`host/src/stories/Greeting.stories.tsx` has one story for each of these. `tools/story-page.mjs` checks them: the page alone (as the server's collector and a test runner meet it), in the manager, and hot updates.

## A play function is a test

Everything a play function tests with arrives in its context, and belongs to that one run: `canvas`, `userEvent`, `expect`, `step`, `mount`. `sb/test` has one export, `fn()`, because a spy is made where the args are written.

```tsx
// Subscribe.stories.tsx
const meta = preview.meta({
  component: Subscribe,
  args: { onSubscribe: fn() },
  // After every story of this form, whatever its play function did.
  afterEach: ({ canvas, expect }) => {
    expect(canvas.queryAllByRole('alert').length + canvas.queryAllByRole('status').length).toBeLessThanOrEqual(1);
  },
});

export const Subscribes = meta.story({
  play: async ({ args, canvas, userEvent, expect, step }) => {
    await step('Fill in the form', async () => {
      await userEvent.type(canvas.getByLabelText('Email'), 'ada@example.com');
      await step('Send it', async () => {
        await userEvent.click(canvas.getByRole('button', { name: 'Subscribe' }));
      });
    });
    await step('The form says thanks', async () => {
      expect(await canvas.findByRole('status')).toHaveTextContent('on its way to ada@example.com');
      expect(args.onSubscribe).toHaveBeenCalledWith('ada@example.com');
    });
  },
});

// Something has to come first: the play function takes `mount`, and shows the story when it is ready.
export const MountsItself = meta.story({
  play: async ({ mount, expect }) => {
    localStorage.setItem(DRAFT, 'grace@example.com');
    const canvas = await mount();
    expect(canvas.getByLabelText('Email')).toHaveValue('grace@example.com');
  },
});
```

```tsx
// .storybook/preview.tsx: before every story of the project, and undone when it goes
beforeEach() {
  const forget = () => {
    for (const key of Object.keys(localStorage)) if (key.startsWith('app:')) localStorage.removeItem(key);
  };
  forget();
  return forget;
},
```

**The libraries.** `expect` is Vitest's (`@vitest/expect`: Jest's matchers on Chai) with Testing Library's matchers for the DOM (`@testing-library/jest-dom`). `fn()` is Vitest's spy (`@vitest/spy`), which also reports each call to the Actions panel. `canvas` and `userEvent` are Testing Library's. Ours is the glue `@vitest/expect` asks for, and the stand-ins below.

**Steps.** Nothing is patched to learn what a play function did. The page hands out the tools, and what it hands out stands in front of the library: a call goes through it, and is reported as a step of the run. That is the stream `core/steps` (`StepEntry` in the contracts). A step has two entries with the same `id`, one when it starts and one when it ends. From `FailsAnAssertion`:

```json
{ "id": 3, "parent": 1, "name": "userEvent.type", "args": [{ "$element": "input" }, "ada at example"], "status": "running" }
{ "id": 3, "ms": 82, "status": "passed" }
{ "id": 7, "name": "expect.toHaveTextContent", "args": ["Thanks!"], "subject": { "$element": "p" }, "status": "running" }
{ "id": 7, "ms": 0, "status": "failed", "error": { "message": "expect(element).toHaveTextContent()\n\nExpected element to have text content:\n  Thanks!\nReceived:\n  Enter an email address.", "stack": "…", "at": { "file": "/src/stories/Subscribe.stories.tsx", "line": 46, "column": 39 } } }
```

So a list is `steps[id] = { ...steps[id], ...entry }`. `name` is what was called (`canvas.findByRole`, `expect.not.toBeInTheDocument`, `mount`). Two names are groups: `step`, which the author named with its first argument, and `afterEach`, the hooks after the play function. `parent` is the group a step happened in. Arguments are in the contracts' encoding, where an element is `{ $element: 'button#save.primary' }` and a function `{ $fn }`. A stream is kept in the tab; the server keeps none.

**A failure** is a failed run: `core/render` `failed`, `status: 'error'`, `during: 'play'`, with the same error as the step that failed. The message is the library's, without the colour codes Chrome is given, and with the two values as a diff where an assertion compared two (Vitest's own `processError`). `at` is the place in the author's file: the call that threw, found from the stack and taken back to the source through the script's source map (Vite's own in dev, and a `.map` next to each script of a static build, which holds no source text and which no page loads until a play function fails). The page shows the story with the error under it, the manager's canvas says "Story failed" as for any failed run, and the server's collector keeps the fact, so the story's status is `error`.

**A story that plays is shown as soon as one that does not.** What it plays with is on its way while its loaders run, and the play function starts when that has arrived. Only a play function that takes `mount` has to wait for it before the story is shown.

**A spy among the args** is named after its arg, and a run starts with it never called. What a play function taught it to answer (`mockReturnValue`), it keeps.

**The step debugger is a global**, `pauseAfter`, set for one story. A number n holds the play function after step n: the next step that can wait (a user event, a `findBy` query, a `step`, `mount`) does not start. Another number moves the hold, taking the global away lets the play function finish, and going back is a rerun with a lower number. No message goes down for it. A step that cannot wait (`getBy`, a plain `expect`) runs on to the next one that can, and the page does not say that it is holding: a host knows from the global, the last step and the run that is not over. Nothing in the manager sets the global yet.

**To know.**

- `afterEach` is part of the test, not a cleanup. It does not run when the story was never shown (it threw while rendering, or a play function never called `mount`) or when the run was stopped. What has to be undone in any case is what a `beforeEach` returns.
- Steps that run at the same time (`Promise.all` of two `step`s) are not told apart: a step is put in the group that started last. The real Storybook has the same.
- `mount` is found in the play function's source, as Vitest and Playwright find a test's fixtures: it has to be taken in the parameter, `({ mount }) => …`. Called without that, it fails and says so.
- The place of a failure is the first frame of the stack. An error that a dependency threw, with no step around it, has none.
- `Prepared.hasPlay` says whether there is a play function. A story with only an `afterEach` has steps too.

**What it costs** a story page of the static build, in JavaScript, against `main` before this (`tools/story-page.mjs` prints these as `play.loads`):

| A story | Before | Now | |
| -- | -- | -- | -- |
| without a spy or a play function | 52.7 KB gzip, 7 scripts | 53.3 KB, 7 scripts | None of the test API. The 0.6 KB is the run itself: `mount` and how it is found, `afterEach`, the element marker. |
| with `fn()` and no play function | 53.3 KB, 9 scripts | 56.3 KB, 10 scripts | Vitest's spy in place of our own ten lines |
| that plays | 104.0 KB, 9 scripts | 166.3 KB, 10 scripts | The assertions: Chai, `@vitest/expect`, the DOM matchers, and the reader of source maps |

A story that plays is not shown later for it: the 62 KB arrive after the story is on the page. A project that declares an `afterEach` in its preview file makes every story a story that plays. The source maps add 0.9 MB of files to this build's 12 MB; a page asks for one when a play function fails. In dev the plugin has Vite prepare the test libraries when it starts, so the first story that plays does not make Vite load the page again.

What is not there: `waitFor`, `spyOn`, `expect.soft` and `expect.poll`, mounting something other than the story, an Interactions panel and the debugger's buttons, and a status that says "passed" for a story whose play function passed (a failed run has `status: 'error'`, a passed one has none).

`host/src/stories/Subscribe.stories.tsx` has a story for each of these, three of them failing on purpose. `tools/story-page.mjs --only play` checks them, in dev and with `--static`.

## Compare it with the real Storybook

`real/` is the real Storybook (11.1.0-alpha.0), built from the same story files as the prototype: `host/src/**/*.stories.tsx`. One command captures a list of screens on both and says what differs:

```sh
PORT=6710 pnpm compare                  # every screen, against your dev server (PORT as for `pnpm dev`)
pnpm compare sidebar                    # only the screens with "sidebar" in their name
pnpm compare controls --area panel      # only the panel of those screens: pictures cropped to it, its parts only
pnpm compare shell-story --dark         # in the dark color scheme
pnpm compare --proto http://localhost:6701/   # against a static build
pnpm compare --help                     # the rest: --real <url>, --out <dir>
```

It builds and serves the real Storybook itself (a second), so the only thing to have running is the prototype. In `compare-out/` (not in git) it leaves one picture per screen, the real Storybook left and the prototype right, and `report.md`, which is also what it prints. Per screen that is a list, here with most of its 22 lines cut:

```
## shell-story
- pixels that differ: 2.5% of the screen · sidebar 6.9% · toolbar 1.7% · canvas 0.1% · panel 3.4%
- not found in the prototype: sidebar: brand · toolbar: zoom · panel: Interactions tab · panel: move button · …
- sidebar: settings button: x 255 → 260, w 32 → 28, h 32 → 28
- panel: Controls tab: w 109 → 81
- panel: first control cell: x 585 → 581, y 680 → 686, w 855 → 859, h 57 → 49, color #8d9398 → #5c6570
- panel: text control: w 820 → 250, font 13px 400 → 14px 400, family Nunito Sans → ui-monospace
```

How to read it:

- A line is a **landmark**: a named part of the UI, found on both sides, with its box and its background compared. The real value comes first.
- Of a part's text, the first that one can see is looked at. When both sides show the same text there, its size, weight, family and color are compared. When they do not, the line gives the two texts, `first text "Set boolean" → "False"`, and compares no more of it: the part is filled differently.
- A part is compared where it is in both pictures. One that is scrolled out of view, or that a menu or dialog lies over, is left out for that screen. Colors are compared when the whole part is in view.
- **Not found** is what the locator says. The part may be there under another role or name; then give it the real one's, or add a second locator.
- The **pixel scores** say where to look, not how alike the two are: a tree that sits 28 pixels lower scores a few percent.
- A difference of 2 pixels or less is left out. The bar is that the UI reads as Storybook's, not that it matches to the pixel, so nothing here fails. It is a list for a person to judge by.
- In a run of several screens, a line is given at the first screen that has it, and after that only counted. Run one screen to see all of its lines. What went wrong in a capture (a step that could not be done, an error in the page) is always given at its screen.

Everything to edit is in `tools/screens.mjs`:

- **A screen** is a name, where it is on each side, and optionally steps (click, hover, fill, scroll to, press a key) and a size. Start the name with the part of the UI it is about. The URLs of the prototype are made in one place there, `story` and `docs`.
- **A landmark** is a name and a Playwright locator, one for both sides when the prototype gives the part the role and the accessible name the real one has. When you build a part that was not found, this is where you say how to find it.

To click around in the real Storybook on these stories: `pnpm --dir real dev` (port 6741, or `REAL_PORT`).

**The stories are shared, three things are not.** A story file imports `sb/test` and `.storybook/preview`; for the real Storybook, `real/.storybook/main.ts` points those two at Storybook's own. What exists twice, and has to be kept in step by hand:

- the preview file: `host/.storybook/preview.tsx` and `real/.storybook/preview.tsx`, which also lists the addons and declares the theme menu (the prototype declares that in `host/vite.config.ts`). The real one also puts `expect` in the context of a play function, where the prototype has it;
- the story globs and the addons: `host/vite.config.ts` and `real/.storybook/main.ts`. The real one has the Accessibility addon, which the prototype has not;
- hand-written docs pages: `host/src/stories/Introduction.docs.md` is markdown with two tags, `real/Introduction.mdx` is MDX.

The run starts by saying whether the prototype has a page for every story and docs page of the real one. It does not check the other way round.

The stories under `Fixture/` are there for this comparison. `EveryControl.stories.tsx` has an arg for every type of control; the panel shows four rows at a time, so the `controls-every-type-…` screens scroll through them. `Counter.stories.tsx` sits deep in the tree, has tags, a play function that passes, one that fails, and a story that throws. Its play functions use plain DOM and `throw`, which both Storybooks have, and click through the context's `userEvent` where there is one, so that the real Interactions panel has a step to show.

Known limits: date and file inputs show in the language of your Chrome, on both sides alike. The docs landmarks are a first pairing: the real Storybook draws a docs page in a frame, the prototype draws it itself.
## Reports: what a story says once it has run

The server reads the list of stories from their source text: ids, titles, names, tags. It cannot read a story's values that way. Args that are spread, imported or computed, the layout a story composes, the toolbar menus of the preview file and a story's height exist once the story has run in a browser. So the server has a browser of its own.

- **A report** is a fact a run of a story states: `core/prepared` (its args, argTypes and parameters as its code composed them), `core/height`, `core/render` (how the run ended, and whether it was the play function that failed), `core/project` (what the preview file declares). The shapes are in the contracts. What a play function did step by step is a stream, `core/steps`, and stays in the tab.
- **The collector** (`plugin/collector.ts`) runs each story once, in the Chrome that is installed, as a page of its own, and hears what the page posts. The dev server starts it after it is up. The static build uses the same one over the files it just wrote. Without Chrome, both go on without reports: pages are then served without a story's values, its height and the toolbar menus.
- **Only runs the server started write these.** A tab's own reports stay in the tab.
- **A report is valid for one revision** (`plugin/revisions.ts`). The revision of a story is a hash over everything its story file loads, read from Vite's module graph without running any of it. Every module counts by what Vite compiled it to, which is the code a browser is served at that moment; nothing below a stylesheet is looked at. A report of another revision is never served. A read that needs one asks the collector, waits at most 400 ms, and answers without it after that. The 400 ms start when the collector's browser is up and has run its first story, so the first page after a cold start waits for that (about a second, once) and is as complete as every later one.
- **The reports are kept** in `node_modules/.cache/storybook/reports.json`. After a restart the server computes the revisions again, and every report that still matches is used as it is.
- **The change signal** (`plugin/signal.ts`, server-sent events on `/_events`) tells an open manager what changed: `{ epoch, key, paths }`. The keys are `index`, `project`, `statuses`, `story:<id>`, `component:<file>` and `link`. The server learns which keys an answer is computed from while it makes the answer, so a signal names the answers to ask again, by their addresses (`paths`), and a manager keeps no record. It asks again for the ones it holds: at once when they are on screen, and otherwise when they are next shown. A page says where the signal was when it was made (`?after=`), so it hears what changed since and nothing of before; a connection that dropped gets what it missed when it connects again.

What the server can say, and which keys each depends on (in `plugin/server-api.ts`, apart from how it is served). An endpoint is handed these as `c.var.sb`; the addresses the manager reads are in [The manager's data](#the-managers-data).

| | Depends on |
|---|---|
| `index()`: the list of stories and docs pages | `index` |
| `story(id)`: the entry, its revision and the valid reports of its last run | `story:<id>`, `index` |
| `statuses()`: the status of every story that has one | `statuses`, `index` |
| `project()`: what the preview file declares, and the toolbar made of it | `project`, `index` |
| `component(ref)`: a component's props and description | `component:<file>` |
| `declared()`: the toolbar's tools and the initial globals, declared in Node | nothing: it changes when the server starts again |

`storybook({ collector: false })` turns the background browser off; `collector: { concurrency: 2 }` runs fewer stories at a time (4 by default, 8 in a build).

What is not there yet:

- Without Chrome the first HTML has none of what a story reports. The tab fills in what its own story page says: the Controls and Actions panels get their values a moment after the story has run, and a docs frame that is out of sight gets its height.
- The sidebar marks a story whose status is `error` or `warning`. Nothing else shows a status yet, and a branch does not show the statuses under it.
- Nothing reads `project()`: the toolbar is declared in Node. It has no address in the API.
- All stories of one file share a revision, so an edit to one of them runs its siblings again.
- A stylesheet that changes for every story (one new Tailwind class in a shared sheet) changes every story's revision.
- A file a story reads without importing it (a `fetch('/data.json')`, an asset named in CSS) is not part of its revision.
- Component meta comes from TypeScript's types, which follow imports Vite's graph does not have. So a save of any script file asks again for the meta that was handed out.

## Measure it

```sh
node tools/measure.mjs http://localhost:6701 static  # HTML without JavaScript, request waves, JavaScript bytes
node tools/profile.mjs http://localhost:6701/story/example-button--primary/controls --label static --net fast4g
node tools/docs-measure.mjs http://localhost:6701    # a docs page with 24 story frames: timing and memory
node tools/link-time.mjs                             # how long the manager takes to link
node tools/save-to-seen.mjs http://localhost:6700/__storybook   # from saving an addon file to seeing it
node tools/generate.mjs 2000 && (cd generated/large && npx vite build --mode storybook)
node tools/story-switch.mjs http://localhost:6700/__storybook    # a story switch, click to rendered: in place, or --no-navigation for a fresh page each time; --docs for a docs page
node tools/heavy-preview.mjs 1000 && (cd generated/heavy && npx vite --port 6712 --strictPort)   # a host with 1,000 modules behind its preview file, to measure against
node tools/story-proposals.mjs http://localhost:6700/__storybook   # a story that changes its own args: typing in a controlled input, a proposal against a newer value, a drag (--video <dir> records it)
node tools/navigation-budget.mjs http://localhost:6700/__storybook --browser webkit   # do a page and its frames share one budget of navigations?
node tools/serve.mjs generated/large/storybook-static 6701 & node tools/sidebar-scale.mjs http://localhost:6701   # the sidebar with 2,000 stories
node tools/generate.mjs 2000 && node tools/collector-measure.mjs generated/large 6790   # what the background browser costs: start, per story, memory, a save
```

Results of the runs in the report are in `tools/results/`; those of the story page in `tools/results/story-page/`.
