# Turbobook

**Live demo: [turbobook.vercel.app](https://turbobook.vercel.app)**

A prototype of what Storybook could look like if it were designed today. It is a design exploration, not planned work: its value is what it proves and what it costs. The findings are in [REPORT.md](REPORT.md).

The design in one paragraph: Turbobook is a Vite plugin in the user's own `vite.config.ts`. The manager is served by their dev server under `/__turbobook/`, with its own React and its own router. It is linked on the user's machine as one graph: the core, the addons and the user's manager file go through one Vite build with a config of the plugin's own, so an addon is plain imports. The server answers every URL with the complete page for that URL. A story is a page of its own, shown in a frame. The manager's data is a JSON API: its endpoints are routes of a Hono app, its pages are routes of TanStack Router whose loaders ask that API, and TanStack Query keeps the answers. An addon brings a server file with endpoints, and one file per panel or page.

## Where it is going

The prototype is being moved to version 2 of its architecture. Read these two before you build anything:

- [ARCHITECTURE.md](ARCHITECTURE.md): the runtimes, what crosses between them and why, and who owns which files.
- [packages/turbobook/src/shared/contracts.ts](packages/turbobook/src/shared/contracts.ts): the same as code. Everything that crosses a runtime boundary is typed there: page state and both URL formats, the story page protocol, reports, the index and a prepared story, the change signal, what an endpoint is handed, and what an addon declares. How the manager reads the server is not a shape of our own, so it is not in that file: see [The manager's data](#the-managers-data). The file was corrected after two reviews; section 9 of the architecture lists every decision.

Import the contracts as `turbobook/contracts`, in the plugin, the manager, the story page and an addon alike. The file has no imports, so it pulls no runtime's code into another. `pnpm test` runs its checks. The code on `main` does not use these shapes everywhere yet: each piece adopts them as it is rebuilt.

## Run it

pnpm. `pnpm install` brings Node 26 with it (`devEngines.runtime` in `package.json`), and everything started through pnpm runs on that Node: a tool by hand is `pnpm node tools/<script>`. System Chrome is used by the checks, and by the dev server and the static build to run every story once (see [Reports](#reports-what-a-story-says-once-it-has-run)).

```sh
pnpm install
pnpm dev                      # http://localhost:6700/__turbobook/  (the host app is at /)
pnpm build                    # the static build, into host/turbobook-static
pnpm serve                    # serves it on http://localhost:6701/ with a plain file server
```

To keep servers running after the shell is gone, use `tools/dev.sh` and `tools/static.sh` instead: they start detached, on all interfaces, and restart what already runs.

**Working in a second checkout?** Give it its own ports: `PORT=6710 pnpm dev`, `STATIC_PORT=6711 pnpm serve`, and the same variables for the two scripts. Ports 6700 and 6701 belong to the main checkout.

Things that will bite you otherwise:

- **A change in `packages/turbobook/src/manager` or in an addon's source needs nothing.** The dev server links the manager again (about 0.2 s) and reloads the page. There is no build step to run and no `dist` folder. A link that fails is printed in the terminal and the page stays as it was.
- **After a change to what is linked, restart the dev server**: the list of addons, an `addon.ts`, adding or removing `.turbobook/manager.*`.
- The dev server's memory grows with every link (about 2 GB after 200 saves). Restart it now and then when you work on the manager all day.
- **After a change in `packages/turbobook/plugin`, restart the dev server.** Vite does not watch the plugin.
- **After a static build, restart the file server** (`tools/static.sh`). It reads the list of files once.
- Only one dev server per checkout: Vite refuses a second one for the same project. The two scripts keep their pid files in the checkout, so they never stop another worktree's server.
- **Icons are `@storybook/icons`, drawn on a 14 px grid.** `shadcn add` writes Lucide imports (it has no setting for this set): swap them for Storybook's names, as in `components/ui/dropdown-menu.tsx`.

## What is where

| Path | What |
| -- | -- |
| `host/` | The user's app: Vite 8, React 18.3.1, `@vitejs/plugin-react`. `turbobook()` is one line in its `vite.config.ts`. Stories are CSF4. |
| `packages/turbobook/plugin/` | The Vite plugin: the link of the manager (`link.ts`), dev middleware, story index, static build, and the reports (`collector.ts`, `revisions.ts`, `reports.ts`, `signal.ts`). Runs on the user's machine. |
| `packages/turbobook/src/manager/` | The manager core: React 19, TanStack Router and TanStack Query as libraries, shadcn/ui on Base UI. Plain source with normal dependencies; linked by `plugin/link.ts`. `router.tsx` is the route table, `read.ts` the typed client, `server.tsx` and `client.tsx` the two sides. |
| `packages/turbobook/src/server/api.ts` | The JSON API: the core's endpoints, and what an addon's server file imports as `turbobook/server`. A Hono app. See [The manager's data](#the-managers-data). |
| `packages/turbobook/src/manager/components/sidebar/` | The sidebar's parts: the tree with the status of its rows, the menu of a story, the search, the filter, the settings menu. `shared/tree.ts` holds what the server and the browser both do with the rows. |
| `packages/turbobook/src/manager/shortcuts.ts` | The keyboard shortcuts: one table, one key listener. A component supplies what its shortcuts do. |
| `packages/turbobook/src/manager/layout.ts` | The layout a browser remembers. See "The shell" below. |
| `packages/turbobook/src/preview/` | The story page: its script and what it says to its host, CSF4 and its lifecycle, how React shows a story, and what a play function tests with. See [The story page](#the-story-page) and [A play function is a test](#a-play-function-is-a-test). |
| `packages/addon-controls`, `addon-actions`, `addon-interactions`, `addon-docs` | Addons. Each is an `addon.ts` (a manifest, read in Node), a server file with its endpoints where it has any, and one file per panel or page with its loader and its component. They import `react`, `turbobook/manager` and `turbobook/server`, and are linked with the core. The docs addon also has the blocks of a docs page: see [Docs pages](#docs-pages). |
| `packages/addon-outline` | An addon that is a tool: one declaration for the toolbar, and a decorator for the story page. |
| `packages/addon-a11y` | Accessibility: the story page's half checks every story with axe once it has run, and reports what it found. See [An addon on the story page](#an-addon-on-the-story-page) and [Accessibility](#accessibility). Its panel lists what was found and highlights it in the story: [The Accessibility panel](#the-accessibility-panel). |
| `outside-addon/` | An addon that is not a workspace package: no `package.json`, no dependencies, no build, its own CSS file. It proves the addon contract. |
| `packages/component-meta/` | The seam around Storybook's own React component meta extractor. |
| `real/` | The real Storybook over the host's story files: the other side of `pnpm compare`. |
| `tools/` | Measurements: `measure.ts`, `profile.ts`, `shift.ts`, `docs-measure.ts`, `e2e.ts`, `state-checks.ts`, `sidebar-checks.ts`, `shell-checks.ts`, `sidebar-scale.ts`, `outside-addon.ts`, `link-time.ts`, `save-to-seen.ts`, `generate.ts`. The UI comparison: `compare.ts`, `screens.ts`. |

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
| `statuses.json` | The status of every story that has one: the worst among what its last run reported | `statuses`, `index` |
| `declared.json` | What is declared in Node: the toolbar's tools and the initial globals | nothing, until the server starts again |
| `story/<story id>.json` | A story: its entry in the index, its revision, and what its last run reported about it (`prepared`, `status`, and the status and count of every fact that has one, `facts`) | `story:<id>`, `index` |
| `interactions/<story id>.json` | The Interactions addon: the steps of the story's test as its last run left them, and what that run failed with | `story:<id>`, `index` |
| `a11y/<story id>.json` | The Accessibility addon: what the check found in the story's last run | `story:<id>`, `index` |
| `controls/<story id>.json` | The Controls addon: the rows of the table, the story's own args, the component's props | `story:<id>`, `component:<file>`, `index` |
| `docs/<docs id>.json` | The Docs addon: a docs page as data, with what every block on it shows | `docs:<id>`, `index`, every story on the page, `component:<file>` |
| `file/<story id>.json` | The addon outside the workspace: where a story comes from | `index` |

What is not there answers `404` with `{ "message": "There is no story …" }`, and the route that asked shows the message where its page would be. A file server has no such words: there the route says which address has no answer.

**A page carries the answers it shows, with two exceptions.** The sidebar's rows and the statuses of the stories would make every page grow with the number of stories. So a page from the server has the rows it shows (what its filter leaves, and of that what is open) and the status each of those rows shows, and tells the browser to fetch `sidebar.json` and `statuses.json` next to its scripts. Those are the two requests for data on a page load.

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
import { createApi, everyStory, missing } from 'turbobook/server';

export default createApi().get('/controls/:storyId', everyStory, async (c) => {
  const story = await c.var.turbobook.story(c.req.param('storyId'));
  if (!story) return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
  const component = story.component && (await c.var.turbobook.component(story.component));
  return c.json({ ...controlsOf(component?.props ?? [], story.prepared), props: component?.props ?? [] });
});
```

```tsx
// src/panel.tsx: the manager, on the server and in the browser
import { api, read, useParams, useSuspenseQuery, type LoaderArgs } from 'turbobook/manager';
import type server from './api.ts';

const controls = (storyId: string) => read(api<typeof server>().controls[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) => context.queryClient.fetchQuery(controls(params.storyId));

export default function ControlsPanel() {
  const { storyId } = useParams();
  const { data } = useSuspenseQuery(controls(storyId));
  return <ControlsTable rows={data.rows} … />;
}
```

- **`c.var.turbobook`** is Turbobook's own data: the index, a story with what its last run reported, a component's meta.
- **Chain the routes** (`createApi().get(…).get(…)`): the type of the chain is what the client reads.
- **A route with a parameter says which ids there are**, so a static build can write its answers: `everyStory` for `:storyId`, `everyDocsPage` for `:docsId`, Hono's `ssgParams` for anything else. A build stops when a page asked for an answer that no file was written for.
- **An addon starts its paths with its own name.** Its routes are served next to the core's and those of every other addon, and the server does not start when two answer at the same address.
- **A page** is the same with `pages: [{ path: 'docs/$docsId', route: './src/docs.tsx' }]`.
- **A tab can say how it went** without its panel being open: `panels: [{ …, fact: 'core/test' }]` names the kind of a report, and the tab shows that fact's `count` in the colour of its `status`. The story's own answer carries those two for every fact (`facts`), so it is in the first HTML and costs no request; the story page of the tab says the newer one.
- **A panel can read the core's answers** with `api()`: the Actions panel reads `story/<id>.json`, which the story's page has asked for already, so it costs no request and has no server file.
- **A loader's return value is not kept.** A component reads the same answers from the cache. An answer a component reads and no loader asked for is fetched after the page has come to life: the dev server warns about such a page, and a static build stops on it.
- **The parameters of a path are text**: `params.storyId` in a loader, `useParams().storyId` in a component. The router learns an addon's routes when it runs, so it cannot check their names.
- An addon needs none of this: `packages/addon-outline` is a tool in its manifest and a decorator for the story page.
- **Code for the story page** is `preview: './src/preview.ts'` in the manifest: see [An addon on the story page](#an-addon-on-the-story-page).
- **Blocks for a docs page** are `blocks: './src/blocks.ts'` in the manifest: the module an MDX file imports them from. See [Docs pages](#docs-pages).

### What is still ours

The story page and its protocol, the session, the reports and the server's browser, and the link that builds the manager are Turbobook's own, as before. Of the manager's data, this is what is not a library: `read()` and the client's base (`src/manager/read.ts`), the route table from the addons (`src/manager/router.tsx`, `plugin/routes.ts`), the two entries (`client.tsx`, `server.tsx`), and the change signal (`plugin/signal.ts`).

## The shell

Sidebar, toolbar, canvas and addon panel. The toolbar is above every page: a story, a docs page, a settings page, an addon's page, an error. The sidebar and the panel can be dragged to another size, the panel sits at the bottom or at the right, and each part can be hidden (`alt S`, `alt A`, `alt T`; `alt D` moves the panel, `alt F` is full screen: sidebar and panel both hidden).

- **What a browser remembers is on `<html>`**, as `data-` attributes and CSS variables, and the stylesheet does the rest. A script in the head puts it there from local storage (`turbobook:layout`) before the first paint. React never renders it: the server's HTML is the same for everyone, and a button that depends on the layout exists once per state, with the stylesheet showing the one that fits (the `nav-hidden:`, `panel-right:` and `full:` variants, and `panel-away:` and `on-canvas:` for a button that depends on what the page has).
- **Below 600 px the sidebar and the panel are drawers.** They are the same two elements, laid out by the stylesheet as sheets that slide up over a dimmed page; from 600 px up (`wide:`) as part of the page. Which drawer is open is one more attribute on `<html>` (`data-drawer`), not remembered. They are deliberately not native popovers: the UI library's menus and tooltips are portaled to `<body>`, and would open underneath an element in the top layer.
- **Every route shows its own problem** (`components/error-page.tsx`). A story that does not exist, a panel that throws, a loader that fails: the problem takes the place of the part that has it. What the server says is not there (a 404 of the API) is a headline in its own words; a failure is the error under one. A part that throws while the server renders it is left to the browser, which shows the error in its place once the page has come to life. A static build stops on any of them, and names the page, instead of writing the error into it.
- **A story file that is broken** shows its error on the story's own page, in the canvas. The index stays as it last was until every story file can be read again, so the sidebar keeps working while a file is being edited.
- **Shortcuts** are a list of plain data in `shortcuts.ts`. The component that owns the state supplies the action with `useShortcuts`; the root route has the one key listener.

## The sidebar tree

`components/sidebar/tree.tsx` and its part of `sidebar.css`. The rules for which rows a page shows are in `shared/tree.ts`, and are tested on their own (`shared/tree.test.ts`).

- **A row is one element**: a link (a page) or a button (a branch). Its icon, chevron and guide lines are CSS, and its indent is a number it carries (`--depth`), so any depth is indented.
- **To a screen reader it is a tree** (`role="tree"`, rows are `treeitem`): a row has a level and a place among the rows under the same branch ("2 of 5"), a branch is open or closed, a page is selected or not. One row is a stop for the Tab key; the arrow keys, Home and End walk the rows, right and left open and close or step in and out, Enter and the space bar open a page. A check finds a row as `getByRole('treeitem', { name })`.
- **A row says how its story's last run went**: a mark at its end. A story shows its own status, a component and a group the worst among the stories below them, and a section nothing. An error and a warning show at all times, and the name of the row has their colour, as in Storybook. A story that passed is quiet: its green check shows while the pointer or the keyboard is on the row. The server has a browser that runs every story, so nearly every story has passed; a check on every row would say nothing, and would bury the two rows that need someone. The status is also what a screen reader is told (`aria-description`). See [Statuses in the sidebar](#statuses-in-the-sidebar).
- **A page arrives with its selected row in the middle of the tree**, in every browser, and nothing moves afterwards. A script at the end of the tree's HTML does it, from the first layout and before the first paint (see `PLACE` in `tree.tsx`), and a `<link rel="expect" blocking="render">` in the head keeps a page that arrives in pieces from being painted before that script is there. It does not wait for the manager's JavaScript; with JavaScript switched off the tree stays at its top. CSS has a property for this, `scroll-initial-target`, but only Chromium knows it.

## Statuses in the sidebar

A story's status is the worst `status` among the facts of its last run on the server: a failed render, a test that failed, an accessibility finding. The server works it out (`statuses.json`), and the sidebar shows it in three places.

**The sidebar says what the server knows of the project**: every story as it is written, run by the server's own browser. A panel shows the story that is on the page, as this tab ran it. With other args or globals the two are not the same story, and can say different things: the row keeps its status, and the panel says that its findings are of the page (see [The Accessibility panel](#the-accessibility-panel)). Nothing a tab runs changes a row.

**A status is of the story's current source, or it is not there.** The server keeps a run with the revision of what the story's page loads. When a file the story is made of changes, that run no longer counts: the row loses its mark until the server has run the story again, which in dev it does by itself, and the change key `statuses` then tells every tab to ask again. A static build has the statuses of the runs the build made, and they stay what they were.

- **The mark at the end of a row** (`.turbobook-mark` in `sidebar.css`). `rowStatuses` of `shared/tree.ts` says what each row shows: a story its own status, a component and a group the worst below, in the tree as it is filtered. The server renders the marks of the rows a page shows; the browser fetches every status next to its scripts and works out the same.
- **The filter**, in the menu next to the search field: "Errors" and "Warnings", above the tags, each with how many stories have it. What is chosen is in the URL (`?status=error,warning`), like the tags, so the server renders the narrowed tree and a link keeps it. A page is left when it has one of the chosen statuses and one of the chosen tags. A static build paints the whole tree first, as for the tags: a file server cannot read a query.
- **The menu of a story**: a press on its mark, or `⌘ ⇧ U` with the focus on its row. It says what the last run found, one line per panel that shows it (`Interactions 16`, `Accessibility 1`, in the colour of the status), and a line leads to that panel. With a dev server it also opens the story's file in the editor. It is one menu for the whole tree, and like the mark it says what the server knows: the `facts` of the story's own answer (`story/<id>.json`, which a link asks for when the pointer comes to it). Nothing in it starts a run.

**What is known is shown, and nothing moves when more arrives.** The server may not have run a story yet, and a machine without Chrome never has. A row then has no mark, and gets one when its status is in. The place of a mark is kept on every row that can have one, so no row moves and no name is cut off at another place.

Not there: anything that starts a run from the sidebar, a status on a docs page, the status of a search result, and `pending` (nothing reports it).

`tools/statuses-check.ts` checks all of it, in dev and with `--static`, in Chrome and with `--browser webkit`. The rules themselves are in `shared/tree.test.ts`.

## The toolbar

One strip, drawn once by the root route, from one list that the server has: the answer at `api/declared.json`, which the root's loader asks for. So it is in the HTML of every page, in dev and in a static build, and nothing is added to it after the first paint.

**A tool is something in the toolbar that sets a global** (the contract's `Tool`). Without `items` it is a switch: the global is on or off, and off unless the project's `initialGlobals` say otherwise. With `items` it is a menu, and choosing an item sets the global to that item's value. The toolbar draws both from the declaration alone, so a tool has no code in the manager. The story reads the global.

The list is, in this order:

| Whose | Declared in | Today |
| -- | -- | -- |
| Built in | `packages/turbobook/plugin/declared.ts` | zoom, grid, background, viewport |
| An addon's | `tools` in its `addon.ts` | outline (`packages/addon-outline`) |
| The project's | `tools` in the plugin's options | the theme menu of `host/` |

A tool for a global that already has one takes its place: a project gives `background` its own colours by declaring it again.

A project's menu, and the decorator that reads it:

```ts
// vite.config.ts
turbobook({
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
// .turbobook/preview.tsx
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

An addon's tool is the same shape, in its manifest. Its other half is a decorator, in the addon's half for the story page ([An addon on the story page](#an-addon-on-the-story-page)):

```ts
// addon.ts
export default {
  tools: [{ global: 'outline', title: 'Outline', icon: 'outline' }],
  preview: './src/preview.ts',
} satisfies Addon;
```

How it fits together:

- **Tools are declared in Node**, because the server renders the toolbar and cannot run the preview file. After a change to an `addon.ts`, restart the dev server; Vite restarts by itself for `vite.config.ts`.
- **The value of an item is what its reader needs.** A background's value is the colour, a viewport's is `{ width, height }`. So nobody keeps a list of names on the other side, and a shared link says the size itself.
- **Who reads a built-in global.** The story page paints `grid` and `background` itself (`src/preview/globals.ts`), so a frame in the canvas, a frame on a docs page and the story opened alone show the same. `viewport` and `zoom` are about the frame and not about what is in it: the canvas reads those two and hands them to the stylesheet. On a docs page they change nothing yet.
- **`initialGlobals` is what a global is while the session does not hold it.** The toolbar has them from the server. The story page imports them (`virtual:turbobook/globals`, written by the plugin from its options), so a story opened alone starts with them too. What a tool sets is held, in the session and in both URLs, only where it differs from them, as with args: choosing the project's own value takes the global out. A menu in which no item is the project's own value (background, viewport) has "Reset" for that.
- **An icon is a name** of `src/manager/components/icons.ts`. A name it does not know shows the tool's title.
- **Two buttons are not tools**: "Reload story" and "Open the story page in a new tab". They are about the frame of the page that is open, so the toolbar has them where there is a canvas. They are at the right, with the layout's buttons, so a tool is in the same place on every page.

Not there: a tool's shortcut (`keys`), a tool that is locked because the story sets its global itself, globals of one story, zoom in and out by steps, and the size fields of the viewport.

## Check it

```sh
pnpm typecheck
pnpm test                                            # the contracts, revisions, the report store, the change signal, argTypes, the rules of the sidebar tree and its statuses, the rows and the debugger of the Interactions panel, the split of an MDX file: no browser needed
pnpm check                                           # against the dev server: the three ways state changes, the state checks, the sidebar checks, the shell checks, the addon from outside, the story page, the Interactions panel, the accessibility addon and its panel, the sidebar's statuses, docs pages
pnpm check:static                                    # the same against the static build that `pnpm serve` serves, as far as it needs no server
pnpm node tools/reports-check.ts http://localhost:6700/__turbobook   # values in the first HTML, a save reaches exactly its stories, a dropped connection
pnpm node tools/e2e.ts http://localhost:6701 --static    # the same without a server
pnpm node tools/state-checks.ts http://localhost:6701 --static
pnpm node tools/shell-checks.ts http://localhost:6700/__turbobook     # the shell: remembered layout before the JavaScript, shortcuts, drags, drawers (add --static for the build)
pnpm node tools/outside-addon.ts http://localhost:6701
pnpm node tools/shift.ts http://localhost:6701 static    # layout shifts on a docs page, blank frames on a story switch
pnpm node tools/sidebar-checks.ts http://localhost:6700/__turbobook   # the first paint, what the tree says to a screen reader, its keys, shortcuts (also from inside a story), search, tag filter, typing in a control, settings pages
pnpm node tools/sidebar-checks.ts http://localhost:6701 --browser webkit   # the same in another engine (also `firefox`)
pnpm node tools/controls-check.ts http://localhost:6701   # every control of the Controls panel, used against the story it changes
pnpm node tools/session-check.ts http://localhost:6701 --static   # args per story, globals, and both URLs against the contract's URL functions
pnpm node tools/story-page.ts http://localhost:6700/__turbobook   # the story page and its protocol: alone, play functions that test, in the manager, hot updates (--static for the build, --browser webkit, --no-navigation, --only alone,play,manager,hot)
pnpm node tools/toolbar-check.ts http://localhost:6701 --static   # the toolbar on every page before any script ran, and every tool against the story, the session and both URLs
pnpm node tools/a11y-check.ts http://localhost:6700/__turbobook   # the accessibility addon on the story page: what it reports, `parameters.a11y`, the highlight by URL, the first paint, the same result from the server's browser (the static build's address for the build, --browser webkit)
pnpm node tools/interactions-check.ts http://localhost:6700/__turbobook   # the Interactions panel: the steps in the first HTML, how they read, a failure, the tab, the step debugger against the story, a press in the manager while a play function types (--static, --browser webkit)
pnpm node tools/a11y-panel-check.ts http://localhost:6700/__turbobook   # the Accessibility panel: the findings in the first HTML, a rule and its elements, the tab, the highlight against the story, a story that changed (--static, --browser webkit)
pnpm node tools/statuses-check.ts http://localhost:6700/__turbobook   # the sidebar's statuses: the marks in the first HTML, the filter by status, the menu of a story, statuses that arrive later (--static, --browser webkit)
pnpm node tools/docs-check.ts http://localhost:6700/__turbobook   # docs pages in MDX: the first HTML, the author's JSX on a story page, blocks that work, a save that shows without a reload (--static for the build)
```

`pnpm test` runs `packages/**/*.test.ts` on Vitest, in Node: no page and no project (`vitest.config.ts`). A component is tested by its stories: the static build runs every one of them and, being `strict`, fails when one fails. A story that fails on purpose is tagged `!test`.

The sidebar checks work out what the tree should show from the story index, so adding a story to `host/` does not break them. They run in system Chrome, or with `--browser` in Playwright's WebKit or Firefox (`pnpm exec playwright-core install webkit firefox`).

`pnpm typecheck` covers the core, the addons (the one outside the workspace too: the paths in `packages/turbobook/tsconfig.json` are how that folder finds `turbobook` and `react`) and the scripts in `tools/`, as one program. Before that it fails on any JavaScript file (`tools/no-javascript.ts`): the scripts are TypeScript that Node runs as it is, typed by the contracts they check. `AGENTS.md` says how one is written. `pnpm check` takes `PORT` and runs the controls, session and toolbar checks too. The scripts print JSON; `problems` and `failed` should be empty, `jumpedBack` false, and `shift.ts` should report no layout shifts and no blank periods.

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

`packages/turbobook/src/manager/session.ts` is what the tab holds: the globals, and for every story the args that replace its own (the contract's `SessionState`).

- **It lives in the tab's memory**, so a control and the story follow a change at once.
- **The URL of the page that is open says the same**, 300 ms after the last change: `?args=…&globals=…`, in the contract's encoding (JSON, plus `{"$date": …}` and `{"$undefined": true}` for what JSON cannot say). A browser lets a page write its URL only so often, and a slider changes sixty times a second.
- **The URL is read when the router arrives somewhere**: a page that was just loaded, a link, back and forward. So a link is the whole state and the server renders the page from it. A URL that says what the last one said (another panel, another tag filter) changes nothing.
- **A link to a story carries the args that story has**, so going to another story and back keeps them. `useLinkSearch()` gives the query of such a link; the sidebar builds its links with it. Globals travel to every page. Whoever makes links renders along with everything a link can say except the args of the open story: typing in a control does not render the sidebar, and its link to the open story follows with the URL.
- **A story frame reads `usePageState(storyId)`**: the globals and that story's args. Its URL is the contract's `storyPageUrl`, and the story page reads it back with `parseStoryPageUrl`. A decorator, `render` and `play` get `globals` in their context; a row or an arg with `if: { global }` follows them.

For an addon: `useArgs(storyId)` is `[args, setArgs(patch), resetArgs(names?)]`, `useGlobal(key)` is `[value, setGlobal]`, `useGlobals()` is every global as a story sees it, `useSession()` is what the session itself holds. `useStoryGlobal(storyId, key)` is a global of one story's own: state of an addon that belongs to that story and is not for sharing, such as the step its debugger stands at. The story in the canvas sees it on top of the session's globals (`usePageState(storyId, { own: true })`, which the canvas's frame asks for and nothing else does). It is in the tab's memory and in the URL of that frame, in no URL of the manager and in no link to the story, and it lasts while the story is the one that is open. `rerun()` runs the story of the canvas again, and `useOpenInEditor()` gives a function that opens a place of the project in the author's editor, or nothing where there is no server to do it. A global's value is the project's own (`initialGlobals`) while the session does not hold it, and setting it to that value, or to `undefined`, takes it out. The toolbar's tools set globals this way. The session is gone when the page is loaded again, except for what the URL holds.

## The story page

A story is a page: `<base>/preview/<story id>/?args=…&globals=…`. Its URL is its whole input, and section 3 of the contracts is its protocol. What is where:

| File | What |
| -- | -- |
| `packages/turbobook/src/preview/page.ts` | The page's script: reads the URL, takes the navigations its host marks, runs a story from its first report to its last. |
| `src/preview/channel.ts` | Everything the page says, as one `postMessage` to its host: reports, proposals, keys. |
| `src/preview/api.ts` | What story code imports as `turbobook/preview`: `updateArgs`, `updateGlobals`, `showStory`, and `channel` for an addon's preview half. |
| `src/preview/csf.ts`, `react.tsx` | What a CSF4 story is made of (its preview, its meta, itself) and its lifecycle; how React shows one. `csf.test.ts` holds the rules. |
| `src/preview/play.ts`, `expect.ts`, `where.ts`, `takes.ts` | What a story does once it can be shown: its play function with `canvas`, `userEvent`, `expect`, `step`, `mount`, `waitFor` and `spyOn`, then `afterEach`, each call reported as a step. Only a story that plays loads these. |
| `src/preview/test.ts` | What story code imports as `turbobook/test`: `fn()`, a spy. |
| `src/preview/fail.ts` | The page's first script, inline: it reports what fails before the page's own script runs. |
| `src/shared/navigate.ts` | The way down, for any host: `showPage(window, url)` and `rerunPage(window, url)`. |
| `plugin/story-page.ts` | Serves the page and, next to it, `entry.js`, whose default export is the story. In dev that is a module of the user's Vite; a static build writes both as files. |
| `src/manager/components/story-frame.tsx` | The one frame, for the canvas and for docs. |
| `src/manager/reports.ts` | What the story pages of this tab reported: `useReport(def, storyId)` for a fact, `useStream(def, storyId)` for a log. |

**A host can ask for the story and not for its test**: the global `shownOnly` (`SHOWN_ONLY`). The story is then shown and its run is over, with `played` as its last word: no play function, no `afterEach`, nothing they need loaded. A play function that takes `mount` is not asked, and the story is shown as any other. A docs page does this for its frames: see [Docs pages](#docs-pages).

**A frame is not tied to a story.** It is created with its first URL and lives on. Another story, other args and other globals are all a navigation of the page inside it, which that page takes without loading again. When it cannot, the browser loads a fresh page, and that works too: the page is broken or still loading, it is on another origin, the browser has no Navigation API, the story has `parameters.isolate`, or the story before it has not stopped 100 ms after it was told to (a play function in a long wait). The canvas is one such frame. On a docs page the frames are a pool by their keys: the nth frame of one page is the nth of the next.

**While the next story is on its way, the one before it stays on the page**, so the canvas is never empty. It takes no input in that time (`inert`), and what it still asks for or throws is not taken for the next story's.

**One run of a story** reports `core/render` `loading`, then `core/prepared` (the story's real args, argTypes, parameters, tags and globals) and `core/project` (what only the preview file knows), then `rendered` and `core/height`, then `played`. Every run that does not fail ends with `played`, with or without a play function, so a host waits for one phase. A failure is `failed` with `status: 'error'` and the error, which the page also shows. A play function or an `afterEach` that fails is `failed` with `during: 'play'`: it is the story's test that failed. Without `during` the story itself failed: it did not load, it threw while rendering, or it threw something nobody caught. A story that got as far as the page stays there, with the error under it; otherwise the error is where the story would be. A run that failed is over: a play function that is still running stops at its next step. Other args or globals for the same story are shown again and are not a run: the component keeps its state and play does not run again. That also holds after a play function failed, since the story is still there. A run that left nothing on the page (it did not load, or it threw while rendering, also later) runs again with its next state.

**What a story can ask.** `updateArgs({ name })` and `updateGlobals({ theme })` change the session, and `showStory(id)` goes to another story with an entry in the history. The page shows what it asked for at once and the host's navigation follows: an input that shows an arg would otherwise lose keys while the answer is on its way. Args cross whole, as the contracts say, built from the state the page has. That state can be one gap behind the session, so a proposal sent within 66 ms of a change to another arg in the manager undoes that change (`tools/story-proposals.ts` shows it). Without a host (the page opened alone) the page navigates itself, and Back returns to the story before a link.

<a id="a-story-that-is-running-keeps-the-focus"></a>**A story that is running keeps the focus it has.** A play function types into whatever has the focus in its page, and a browser has one focus. When the manager's document takes it, Chrome and WebKit forget which element of the framed page had it: the rest of the keys of a `userEvent.type` go to the page's body, the step still passes, and the test fails later for a reason that is not its own (7 of 8 tries with a press 20 ms into the typing). So while a run is under way and the focus is in the story's frame, a press on a button, a link or a toggle of the manager takes no focus; the click itself happens as always. It is one listener in the frame component (`story-frame.tsx`), for every button, tab, row and switch, so no part of the manager has to think of it. Every other press is left as it is, because a run can last (the debugger holds it, a play function waits): text can be selected, and someone who clicks in a field means to type there. So three things still take the focus from a running story: a menu that opens (the theme menu, the filter), which takes it itself and not by a press, a click into a field, and a press on a place that is none of those (text, an empty place). And what keeps the story's focus keeps it from the manager: after a press on a row of the sidebar while a story is held, the arrow keys go to the story. And the other way round a play function takes the focus from the manager when it clicks or tabs in the story: someone typing in the search field while a story plays can lose the rest of a word to it. (`tools/sidebar-checks.ts` did, two times in five, until it waited for the run.) `tools/interactions-check.ts` checks the press, in Chrome and WebKit.

**A story file that is deleted** is not taken away from a page that has it loaded: Vite would have the page import the file again, which can only fail, so the plugin stops that update. The index and the sidebar follow as for any change.

**The lifecycle is Storybook's own**, from `composeStory` and `prepareStory`:

| Taken | Left out |
| -- | -- |
| Args replace each other from preview to meta to story; parameters and argTypes merge all the way down | `mount(<Other />)`: a play function shows the story, not something else |
| Tags, with `!tag` to take one away; the last word counts | `waitForElementToBeRemoved`, and the other helpers of Testing Library outside `canvas` and `waitFor` |
| Globals: the project's `initialGlobals`, then the page's, then the story's own on top | A decorator that calls `Story({ args })` with other args |
| `argTypes.mapping` (of a list, every item) and `if`, applied in the story page | Story hooks outside React (`useArgs`, `useEffect` of the preview API): `updateArgs` is a plain function |
| Loaders: level after level, the loaders of one level together, into `loaded` | `story.test()`, `preview.type()`, `runStep` as an annotation |
| `beforeEach`: in order, and what each returns runs, last first, before the next story starts | `argsEnhancers`, `argTypesEnhancers` (the server merges argTypes with component meta) |
| Decorators: the story's own closest to the component | Mocking a module |
| `addons` in `definePreview`: each is a level of annotations outside the preview file's own | |
| `play` with `canvas` (Testing Library, bound to the story), `userEvent`, `expect`, `step`, `mount`, and an `abortSignal` | |
| `mount`: a play function that takes it in its parameter runs before the story is shown, and shows it itself | |
| `afterEach`: after the play function, the story's own first, every hook also after one that threw. Unlike Storybook's, also after a play function that failed | |
| A story that changes ends the run before it: every tool of the play context throws from then on | |

**In dev** `entry.js` accepts its own hot updates. An edit to the story's file or to the preview file runs the story again in place. An edit to a component under it is Fast Refresh: shown again, not a run. An edit to the file of a story that is not on screen is there when that story is shown. A file that does not load fails the run with Vite's reason, and runs again once it is fixed.

`host/src/stories/Greeting.stories.tsx` has one story for each of these. `tools/story-page.ts` checks them: the page alone (as the server's collector and a test runner meet it), in the manager, and hot updates.

## A play function is a test

Everything a play function tests with arrives in its context, and belongs to that one run: `canvas`, `userEvent`, `expect`, `step`, `mount`, `waitFor`, `spyOn`. `turbobook/test` has one export, `fn()`, because a spy is made where the args are written.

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
// .turbobook/preview.tsx: before every story of the project, and undone when it goes
beforeEach() {
  const forget = () => {
    for (const key of Object.keys(localStorage)) if (key.startsWith('app:')) localStorage.removeItem(key);
  };
  forget();
  return forget;
},
```

**The libraries.** `expect` is Vitest's (`@vitest/expect`: Jest's matchers on Chai) with Testing Library's matchers for the DOM (`@testing-library/jest-dom`). `fn()` is Vitest's spy (`@vitest/spy`), which also reports each call to the Actions panel. `canvas`, `userEvent` and `waitFor` are Testing Library's, `spyOn` is Vitest's. Ours is the glue `@vitest/expect` asks for, and the stand-ins below.

**Steps.** Nothing is patched to learn what a play function did. The page hands out the tools, and what it hands out stands in front of the library: a call goes through it, and is reported as a step of the run. That is the stream `core/steps` (`StepEntry` in the contracts). A step has two entries with the same `id`, one when it starts and one when it ends. From `FailsAnAssertion`:

```json
{ "id": 3, "parent": 1, "name": "userEvent.type", "args": [{ "$element": "input" }, "ada at example"], "status": "running" }
{ "id": 3, "ms": 82, "status": "passed" }
{ "id": 7, "name": "expect.toHaveTextContent", "args": ["Thanks!"], "subject": { "$element": "p" }, "status": "running" }
{ "id": 7, "ms": 0, "status": "failed", "error": { "message": "expect(element).toHaveTextContent()\n\nExpected element to have text content:\n  Thanks!\nReceived:\n  Enter an email address.", "stack": "…", "at": { "file": "/src/stories/Subscribe.stories.tsx", "line": 46, "column": 39 } } }
```

So a list is `steps[id] = { ...steps[id], ...entry }`, which is `foldSteps` of the contracts. `name` is what was called (`canvas.findByRole`, `expect.not.toBeInTheDocument`, `mount`, `waitFor`, `spyOn`). Two names are groups: `step`, which the author named with its first argument, and `afterEach`, the hooks after the play function. `parent` is the group a step happened in. Arguments are in the contracts' encoding, where an element is `{ $element: 'button#save.primary' }` and a function `{ $fn }`. A step that the debugger can hold before says `waits: true`. A stream is kept in the tab; the server keeps none.

**The summary.** When the test is over, the run says it once more as a fact, `core/test`: `{ status: 'success' | 'error', count, steps }`, with the steps as the list above. A fact is what the server's browser keeps, so a panel has the steps of a run it was not there for in its first HTML, and a story whose test passed has a status: `success`. The test is the play function and the `afterEach` hooks that take a tool. A story without a test reports no steps and no summary, and `Prepared.tested` says which of the two a story is. A play function that uses no tool (plain DOM and `throw`) is a test with no steps: when it throws, the summary says `error`, and what it threw is in `core/render`. A run that fails with its test under way (the story throws on a click) says the summary then, with the steps so far.

**`waitFor` and `spyOn`.** `waitFor(() => expect(spy).toHaveBeenCalled())` is one step. What its callback does is tried again and again, and none of that is a step. (A callback that is itself still waiting when the `waitFor` gives up goes on by itself, and what it does from then on is a step again.) When its time is up it fails with what the callback last threw, at the place of the `waitFor`; Testing Library's own message would add the whole page. `spyOn(object, 'method')` is a step too, and the spy is its run's: when the next story comes, or the run has failed, the method is the object's own again.

**A failure** is a failed run: `core/render` `failed`, `status: 'error'`, `during: 'play'`, with the same error as the step that failed. The message is the library's, without the colour codes Chrome is given, and with the two values as a diff where an assertion compared two (Vitest's own `processError`). `at` is the place in the author's file: the call that threw, found from the stack and taken back to the source through the script's source map (Vite's own in dev, and a `.map` next to each script of a static build, which holds no source text and which no page loads until a play function fails). The page shows the story with the error under it, the manager's canvas says "Story failed" as for any failed run, and the server's collector keeps the fact, so the story's status is `error`.

**A story that plays is shown as soon as one that does not.** What it plays with is on its way while its loaders run, and the play function starts when that has arrived. Only a play function that takes `mount` has to wait for it before the story is shown.

**A spy among the args** is named after its arg, and a run starts with it never called. What a play function taught it to answer (`mockReturnValue`), it keeps.

**The step debugger is a global**, `pauseAfter`, set for one story. A number n holds the play function after step n: the next step that can wait (a user event, a `findBy` query, a `step`, `mount`, a `waitFor`) does not start. Another number moves the hold, taking the global away lets the play function finish, and going back is a rerun with a lower number. No message goes down for it. A step that cannot wait (`getBy`, a plain `expect`) runs on to the next one that can, and the page does not say that it is holding: a host knows from the global, the last step and the run that is not over. The Interactions panel sets it: see [The Interactions panel](#the-interactions-panel).

**To know.**

- **A hook gets the tools it takes.** An `afterEach` that takes one in its parameter, `({ canvas, expect }) => …`, is part of the test, and so is one that takes its context whole, `(context) => …`. One that takes none, `({ parameters }) => …` or `() => …`, loads none and is not: it runs after the test, wherever it is declared, and what it throws fails the run, not the test. That is how an addon's check of a story costs a story nothing it does not use. The rule is `takes.ts`, the one that finds `mount`.
- `afterEach` is not a cleanup. It does not run when the story was never shown (it threw while rendering, or a play function never called `mount`) or when the run was stopped. What has to be undone in any case is what a `beforeEach` returns.
- Steps that run at the same time (`Promise.all` of two `step`s) are not told apart: a step is put in the group that started last. The real Storybook has the same.
- `mount` is found in the play function's source, as Vitest and Playwright find a test's fixtures: it has to be taken in the parameter, `({ mount }) => …`. Called without that, it fails and says so.
- The place of a failure is the first frame of the stack. An error that a dependency threw, with no step around it, has none.

**What it costs** a story page of the static build, in JavaScript, against `main` before this (`tools/story-page.ts` prints these as `play.loads`):

| A story | Before | Now | |
| -- | -- | -- | -- |
| without a spy or a play function | 52.7 KB gzip, 7 scripts | 53.3 KB, 7 scripts | None of the test API. The 0.6 KB is the run itself: `mount` and how it is found, `afterEach`, the element marker. |
| with `fn()` and no play function | 53.3 KB, 9 scripts | 56.3 KB, 10 scripts | Vitest's spy in place of our own ten lines |
| that plays | 104.0 KB, 9 scripts | 166.3 KB, 10 scripts | The assertions: Chai, `@vitest/expect`, the DOM matchers, and the reader of source maps |

A story that plays is not shown later for it: the 62 KB arrive after the story is on the page. A project that declares an `afterEach` that takes a tool in its preview file makes every story a story with a test. (These are the numbers of the piece that built this. With the accessibility addon in the project a story page also loads axe: see [Accessibility](#accessibility).) The source maps add 0.9 MB of files to this build's 12 MB; a page asks for one when a play function fails. In dev the plugin has Vite prepare the test libraries when it starts, so the first story that plays does not make Vite load the page again.

What is not there: `expect.soft` and `expect.poll`, mounting something other than the story, `spyOn` outside a play function (in a `beforeEach`), and the steps of the try that ended a `waitFor`.

`host/src/stories/Subscribe.stories.tsx` has a story for each of these, four of them failing on purpose. `tools/story-page.ts --only play` checks them, in dev and with `--static`.

## An addon on the story page

An addon's half for the story page is annotations, like those of a preview file: decorators, `beforeEach`, `afterEach`, loaders, parameters, `initialGlobals`. Its manifest names the module, and the project's preview file imports it and lists it:

```ts
// the addon's addon.ts
export default {
  tools: [{ global: 'outline', title: 'Outline', icon: 'outline' }],
  preview: './src/preview.ts',
} satisfies Addon;
```

```ts
// the addon's src/preview.ts
export default { decorators: [withOutline] } satisfies PreviewAddon;
```

```tsx
// the project's .turbobook/preview.tsx
import a11y from 'turbobook-addon-a11y/preview';
import outline from 'turbobook-addon-outline/preview';

export default definePreview({
  addons: [outline, a11y],
  parameters: { layout: 'padded' },
});
```

- **Each addon is a level of annotations outside the preview file's own**, in the order they are listed. So its decorators go around the project's, its `beforeEach` runs before the project's and its `afterEach` after, its parameters are what the project's, a meta's and a story's go over, and its `initialGlobals` are the project's. Nothing else is new: a theme is a decorator, a mock is a `beforeEach` that returns its undoing, a check is an `afterEach`.
- **Nothing is injected.** A story carries all it needs through the imports of its own file, so it is the same story in a test runner or another tool. The price is that an addon is named twice: in `vite.config.ts` for what Node reads, and in the preview file for the story page. The plugin reads the preview file's `import` statements each time it compiles it, and says so when one is missing: `The addon "turbobook-addon-a11y" has a half for the story page, … and .turbobook/preview.tsx does not import it.` It looks at that file's own imports, so the import has to be there and not in a file it imports. It does not look whether what was imported is also listed in `addons`.
- **It costs a story page what the half imports**, and an addon that is not listed costs nothing. A half that needs something large asks for it when it uses it, with an `import()` of its own, as the accessibility check does.
- **What it says is a report**: `channel.report(definition, value)` from `turbobook/preview`, with a definition (`defineReport`) that the addon's two halves share. A fact is kept by the server's browser like the core's own: an endpoint of the addon reads it as `(await c.var.turbobook.story(id)).reports['a11y/result']`, and its `status` counts towards the story's.
- **What it is told is state.** A decorator and a hook get `globals` and `parameters` in their context. Code that is neither listens to `channel.onState`. Nothing sends a half a message.
- **Its type** is `PreviewAddon`: of `turbobook/preview` for a half that needs no renderer, of `turbobook/react` for one with decorators.

Not there: `vite` in the manifest, plugins of an addon for the user's graph. Nothing needed it: Vite prepares a CommonJS package that a half imports (axe is one) when the first story page asks for it, and on a cold start that did not load the page again (tried twice on Vite 8.4.1).

## Accessibility

`packages/addon-a11y`. After a story has run, play function and all, its page checks what is in its body with [axe](https://github.com/dequelabs/axe-core) and reports what that found. It is an `afterEach` that takes no tool, so it is not part of the story's test and makes no story load what a test needs.

```ts
// A story, a meta or the preview file. The innermost says it.
parameters: {
  a11y: {
    test: 'error',            // 'todo' (the default): a finding is a warning. 'error': it is an error. 'off': not checked.
    config: { rules: [{ id: 'color-contrast', enabled: false }] },   // what axe is configured with
    options: { runOnly: ['wcag2a', 'wcag2aa'] },                      // the options of the run
    context: '#main',         // what is checked. Left out: the body
  },
}
```

The names are the real Storybook's, so the story files that both run say the same to both.

**The report** is the fact `a11y/result` (`turbobook-addon-a11y/report`): three lists of rules, `violations`, `incomplete` (what a rule could not decide, such as text on a gradient) and `passes`. A rule has axe's `id`, `help`, `description`, `helpUrl`, `impact` and `tags`, how many elements it has there (`total`) and the first 50 of them (`nodes`). An element is its selector, and where something is wrong also the element as written (cut at 300 characters) and what is wrong. `count` is the number of rules that failed; `status` is `success`, or `warning` or `error` as `test` says. A finding does not fail the run. From `Fixture/Notice`, Hard To Read:

```json
{ "status": "warning", "count": 1,
  "violations": [{ "id": "color-contrast", "impact": "serious", "help": "Elements must meet minimum color contrast ratio thresholds", "helpUrl": "https://dequeuniversity.com/rules/axe/4.14/color-contrast?application=axeAPI",
    "total": 1, "nodes": [{ "target": ["p"], "html": "<p style=\"…\">After that, your projects can be read and not changed, …</p>", "summary": "Fix any of the following:\n  Element has insufficient color contrast of 1.91 (foreground color: #b8bcc0, background color: #ffffff, …). Expected contrast ratio of 4.5:1" }] }],
  "incomplete": [],
  "passes": [{ "id": "button-name", "help": "Buttons must have discernible text", "total": 1, "nodes": [{ "target": ["button"] }] }, "… 12 more rules …"] }
```

The server's browser hears the same as a tab and keeps it, and the story's status counts it: the sidebar marks a story with a finding. A panel's endpoint reads the fact from `c.var.turbobook.story(id)`.

**Highlighting is state**, as the step debugger is: the story global `a11yHighlight: { list, rule }` draws a line around the elements that rule has in that list, in what the page's own last check found. Without `rule` it is every rule of the list. The panel sets it for one story; a URL does the same:

```
<base>/preview/fixture-notice--hard-to-read/?globals={"a11yHighlight":{"list":"violations","rule":"color-contrast"}}
```

The line is a rule in a style sheet of the page's own (`adoptedStyleSheets`), by the element's selector. So nothing of the story is touched, and an element that is rendered again keeps its line. The line is of the last check: after other args, which are not checked again, it can be around something that is no finding any more.

**When it runs.** After the browser has made a frame of the story, after its test, and before the run's last word, `played` or `failed`: a host that waits for the end of a run has the result. It waits for that frame 100 ms at most: a story frame below the fold, or in a tab nobody looks at, gets no frame for seconds. A test that failed leaves a story to check; a story that never came up does not. Other args or globals are not a run, so they are not checked again: running the story again is. A story that is replaced while its check is under way does not wait for it, and what that check finds is dropped.

**What it costs**, on the static build of this repository, against `main` without the addon. `pnpm node tools/run-cost.ts <dir>` measures it: the median of 9 loads in a browser with nothing cached. Every number below is in `tools/results/run-cost-before.json` or `run-cost-after.json`.

| A story page | JavaScript, gzip | First paint | Story on the page | Run over |
| -- | -- | -- | -- | -- |
| Button, before | 55.0 KB | 40 ms | 27 ms | 28 ms |
| Button, now | 238.8 KB | 44 ms | 27 ms | 99 ms |
| Page, before | 53.5 KB | 44 ms | 27 ms | 27 ms |
| Page, now | 236.8 KB | 40 ms | 29 ms | 109 ms |
| Subscribe (plays), before | 162.4 KB | 44 ms | 26 ms | 283 ms |
| Subscribe (plays), now | 346.7 KB | 36 ms | 25 ms | 368 ms |
| a story that plays, with `test: 'off'`, now | 163.3 KB | 32 ms | 23 ms | 53 ms |

- **axe is 184 KB of JavaScript over the wire (660 KB to parse), for every story page of a project that lists the addon.** It is one chunk with one address, so a browser fetches it once. The page asks for it once the story is on the page, so a story is there and painted when it was before. A paint lands on a frame, so it is 32 to 44 ms, before and now.
- **A run is over 70 to 85 ms later** in a fresh page: a frame, then fetching and compiling axe. That is what a host waits longer for.
- **The check itself is short on small stories and long on large pages**, and it runs on the page's own thread, which a story frame shares with the manager. In a page that has axe already: 2 to 13 ms over the stories here, 4 ms in the middle. Next to a table of 500 rows (3,000 elements): 0.2 s. Of 2,000 rows (12,000 elements): 0.8 s. For that long the story and the manager do nothing, once per run of that story.
- **The server's browser**, over the 59 stories that `main` has too: 3.5 s before and 3.8 s now, eight at a time as a build runs them. One at a time 6.4 s and 8.2 s, about 32 ms a story, because every story is a fresh page there and compiles axe again.
- **The fact is small**: 1.8 KB of JSON in the middle, 3.1 KB on average, 10.5 KB at most here, and 5.5 KB next to the table of 2,000 rows, because a rule lists 50 of its elements and counts the rest. The server keeps it; no page reads it until a panel's endpoint serves it. The summary of a test, `core/test`, is 0.7 KB in the middle and 16 KB for a play function of 150 steps.
- **A project without the addon pays nothing**: no file of it is in a story page.

To know:

- The body is checked, not the document: a rule about a whole page (its title, its one `main`, its first heading) is not asked of a story, and `region` is switched off for the same reason. What a story puts outside its root, a dialog in a portal, is checked.
- An element in a shadow tree or in a frame is in the report, with a selector per tree, and cannot be highlighted: a style sheet of the page does not reach into the next tree.
- A rule lists the first 50 of its elements. The highlight draws those.
- The line is drawn with `outline`, so an element that is see-through has a see-through line, and an ancestor that clips its content clips the line.
- The same engine gives the same result in a tab and in the server's browser. Another engine finds the same rules and can write an element differently.

Not there: a tool that switches the check off for a session, simulating how colours are seen, and checking again without running the story again.

`host/src/stories/Notice.stories.tsx` has a story for each of these. `tools/a11y-check.ts` checks them, in dev and on a build, in Chrome and WebKit.

## The Accessibility panel

The manager's half of `packages/addon-a11y`: what the check found in a story, and a way to see it in the story.

| File | What |
| -- | -- |
| `addon.ts` | The manifest: the server file, the panel, the fact its tab shows (`a11y/result`), and the half for the story page. |
| `src/api.ts` | The endpoint: `a11y/<story id>.json` answers with what the check found in the last run the server kept. It passes the fact on as it is. |
| `src/panel.tsx` | The panel. |

**Three lists**, as in Storybook: the rules that failed (Violations), those that passed, and those axe could not decide (Inconclusive), each with how many rules it has. They are the core's `Tabs` (shadcn's, on Base UI), which an addon gets from `turbobook/manager` like every other part of the manager's UI. A rule is a line: what it asks for, axe's name for it, how bad it is when it fails, and how many elements it has. Open, it says what the rule is for, links to where axe explains how to fix it, and lists the elements: where each is (its selector), how it is written, and what is wrong with it in axe's words. A rule lists its first 50 elements and says how many more there are.

**The panel shows the story that is on the page**: what the story page of this tab found when it checked it. The server's last run is of the story as it is written, so it counts for a page that shows the story so, until the tab's own check is in.

**First paint is final when the server knows.** A page of a story as it is written arrives with the findings of the server's run and the count in the tab. The story page of the tab then checks the story itself, and that result takes the place of the server's. The same engine finds the same, so nothing changes. **When the server knows nothing** (no Chrome, or a story it has not run yet) the panel starts with its three lists and no counts, and the tab's own check fills it. The places of the counts are kept, so no tab moves.

**A page with other args or globals** shows another story than the server ran. The panel then shows none of the server's findings: it starts without counts, the tab's own check fills it, and a line says which story the findings are of: "These are the findings of the story as this page shows it, with other args or globals. The sidebar says how the story went as it is written." (The count in the panel's tab is not yet that strict: until the tab's check is in, it says what the server found. One way to read a fact in the manager, SB-2687, is where that belongs.)

**The tab** says how many rules failed, in the colour of the status: `1` in orange for a warning, in red where the story's `parameters.a11y.test` is `'error'`, `0` in green.

**The highlight** is the story's own global `a11yHighlight`, which the story page draws from (see above). A rule has a button that highlights its elements, and the bar has one that highlights every finding of the list that is open; it follows to another list, and the highlight of one rule goes when its list does. While a run is under way the buttons are off: the story page draws from the check of the run it is in, and that is not in yet. One highlight at a time, and no message goes to the story page. It is state of one story that is not for sharing (`useStoryGlobal`): it is in no URL of the manager, and it ends when the story is left.

**The panel's own findings are of one run.** While the next run is under way the panel keeps what the last check found, so nothing blinks. A run that is over without a check (the story failed before it got that far, or is not checked any more) leaves none.

**A story that changed after it was checked.** Other args or globals are shown and not checked again. The panel then says so in a line, "The story changed after it was checked. These are the findings of before.", with a button that runs the story again, and no highlight is drawn: a line from the selectors of before could be around anything now. The findings stay listed, since most of them still hold. The story page is the one that knows: it keeps the args and globals its check was of, and says with the fact itself (`changed`) that it shows the story otherwise now.

**To know.**

- A story with `parameters.a11y.test: 'off'` says that it is not checked.
- A check that itself failed (axe did not load, or was given something it cannot read) shows its message in place of the lists.
- Which list is open, and which rules, is kept while the panel is on screen, also from story to story. It is not in the URL.
- The panel is linked with the manager like every panel, so every story URL carries its code: 5.5 KB of JavaScript and 1.2 KB of CSS, gzip, together with the sidebar's part and the core's tabs (see the pull request of SB-2677). The findings of a story are in a page only when this panel is the one that is open.

Not there: choosing one element of a rule and highlighting only that, a button that copies a link to a finding, and expanding or collapsing every rule at once.

`tools/a11y-panel-check.ts` checks it against `host/src/stories/Notice.stories.tsx` and `EventCard.stories.tsx`, in dev and with `--static`, in Chrome and with `--browser webkit`.

## The Interactions panel

`packages/addon-interactions`: the steps of a story's test, as they happen, and a debugger to walk through them. It is the first panel written on the addon shape from nothing, and the first that reads a stream.

| File | What |
| -- | -- |
| `addon.ts` | The manifest: the server file, the panel, and the fact its tab shows (`core/test`). |
| `src/api.ts` | The endpoint: `interactions/<story id>.json` answers with the steps of the last run the server kept, and what that run failed with. |
| `src/steps.ts` | The rules, as plain data: which rows the list has, and what each button of the debugger asks for. `steps.test.ts` holds them. |
| `src/value.tsx` | How a step reads: `userEvent.click(<button#save.primary>)`, `expect(<p>).not.toHaveTextContent("Thanks!")`. |
| `src/panel.tsx` | The wiring and the panel itself. |

**Three things say what it shows.** The server: the steps of the last run its browser made (`core/test`, a fact, so it is kept and a static build has it). The story page of the tab: its own run as it happens (the stream `core/steps`), and its `core/test` when the test is over. The session: where the debugger was told to hold, the story's own global `pauseAfter`.

**The list does not start empty and grow.** A page arrives with the steps of the server's run, and the story page of the tab then runs the story itself. That run confirms what the page came with: each row becomes what the run says of it when the run gets there, the rows it has not come to stay as they ended last time, and the status keeps saying how the last finished run went. So for a test that goes the way it went on the server, the first paint is the last one: the only thing that changes is the icon of the step that is running. A run somebody is watching is shown as a run: after any button of the debugger, the status says `RUNS` or `PAUSED` and the steps still to come are dimmed. A run that is over shows its own steps and nothing else.

**When the server knows nothing of a story's run**, the panel starts empty and the story page of the tab says all of it as it plays: whether the story has a test, then each step, then how it went. That is any machine without Chrome, and a dev server that has not run the story yet. What arrives is only added: the debugger's bar when the story turns out to have a test, the steps under one another, and the count in the tab, whose place is kept from the first paint. Nothing that is on the page moves for it, and that run is shown as a run (`RUNS`), since there is no last one to show instead.

**A step reads as it was written.** An element is `<button#save.primary>`, a spy has the name of its arg, a pattern is `/subscribe/i`, a class is its name. A `step` is the name the author gave it, with its steps indented under it. Two things were added to the contracts' encoding for this: a spy is named by its mock name, and a regular expression by its source.

**A failure** is on the step that failed: the library's message, a diff coloured by side where two values were compared, and the place in the author's file. With a dev server the place is a button that opens the file in the editor, at that line (`useOpenInEditor`, which asks Vite's own `/__open-in-editor`). What a play function threw outside every step is under the list. The endpoint leaves the stack of an error out: it names files as they are on the machine that ran the story, and an answer is for anyone to read.

**The tab** says `16` in green or `11` in red on every panel of the story, from the first HTML when the server has the run.

**The debugger** is five buttons, as in Storybook: to the start, back, forward, to the end, and run again. A row is a button too: it holds the story before that step. All of them set the story's `pauseAfter` and, to go back, run the story again; the story page is never sent a message.

- **It stands before a step that can wait, and nowhere else.** A user event, a `findBy` query, a `step`, `mount`, `waitFor` and the `afterEach` group can wait (`waits` on a step). A `getBy` query, a plain `expect` and `spyOn` cannot: a run goes on through them to the next step that can. So only the rows the debugger can hold before are buttons, back and forward go from one such step to the next, and the line is drawn where the run stands, which is after whatever ran on.
- **The page does not say that it is holding.** The panel says `PAUSED` when the run was told to hold, has come that far, has no step in the middle, and is not over. Between two steps, in code of the play function that uses no tool, that is said a moment too early.
- **Forward from the last step that can wait lets the run go**, so a run that was walked to its end leaves no hold behind.
- **A hold belongs to the story in the canvas.** It ends when another story or page is opened, and neither the link to the story's own page nor a frame on a docs page carries it: `pauseAfter` is state that is not for sharing.
- **A click on the debugger does not take the focus**, and neither does any other press in the manager while a story runs: see [A story that is running keeps the focus](#a-story-that-is-running-keeps-the-focus).
- **Stepping fast**: a button counts from where the run was told to hold, not from how far the story has come. So three clicks on forward are three steps, also when the story has followed none of them yet; the frame is navigated once per 66 ms, with the last state.

**A static build** has all of it but the editor: the list and the tab are in the HTML, from the run the build made, and the debugger works, because the story page it talks to is a set of files and its only input is a URL.

**What it costs.** The panel is linked with the rest of the manager, like every panel, so every story URL carries its code, whether its story has a test or not. Of the static build, against `main` before this:

| On a story URL | Before | Now |
| -- | -- | -- |
| The manager's JavaScript | 230.6 KB gzip, 4 scripts | 234.2 KB, 4 scripts |
| The manager's stylesheet | 13.4 KB | 14.2 KB |
| The page of a story without a test, on Controls | 12.56 KB | 12.61 KB: the tab's fact rides in the story's answer |
| The page of `Subscribes`, on Interactions | | 12.3 KB, with its 16 steps |

So the panel is 3.7 KB of JavaScript, the same on every URL. A story that does not play pays that and nothing else: no request, and no step in its HTML. The steps of a story are in a page only when the Interactions panel is the one that is open.

Not there: collapsing a group, a button that scrolls to the end or to the error, the note that a story changed while it was debugged, and `PAUSED` in the tab (a tab shows a fact, and a hold is not one).

`tools/interactions-check.ts` checks all of this against the stories of `host/src/stories/Subscribe.stories.tsx`, in dev and with `--static`, in Chrome and with `--browser webkit`.

## Docs pages

A docs page is an MDX file, as in Storybook: prose, docs blocks under the names Storybook gives them, and JSX of the author's own with its own imports.

```mdx
import { Canvas, Controls, Meta } from 'turbobook-addon-docs/blocks';

import { Header } from './Header';
import * as HeaderStories from './Header.stories';

export const people = ['Ada Lovelace', 'Grace Hopper'];

<Meta of={HeaderStories} />

# Header

The bar at the top of a page.

<Canvas of={HeaderStories.LoggedOut} />

<Controls />

<div style={{ display: 'grid', gap: 12 }}>
  {people.map((name) => (
    <Header key={name} user={{ name }} />
  ))}
</div>
```

**One rule splits the file, from top to bottom** (`packages/turbobook/plugin/mdx.ts`):

| In the file | Where it is shown |
| -- | -- |
| Markdown, and HTML that is written out (`<br />`, `<kbd>`, `<details>`) | The manager, as the HTML it stands for |
| An element imported from a blocks module | The manager, as its name and its props, which are data |
| Any other JSX or expression | A story page, in a frame: it is the author's own code |
| `import` and `export` lines | Module code, for the author's JSX. The import of the blocks is taken out. |

So the manager is sent data and never runs the author's code, and the author's JSX runs where a story runs: with the app's React (18 here, next to the manager's 19), the app's styles and the preview file's decorators.

- **Both halves come from one run of MDX's own compiler** (`@mdx-js/mdx`), with one plugin in it. The plugin reads the parts for the manager off the compiler's tree (`DocsPart` in the contracts) and leaves the module code and one component per piece of JSX, which the compiler then writes as a module. 12 ms for a page. A file is compiled twice, by two readers that each keep one half: the index keeps the parts, Vite's transform the module.
- **A piece of the author's JSX is a story**, an inline story: `<docs id>-inline-<n>`, with the tag `inline`, which keeps it out of the sidebar. The MDX file is its story file: the plugin adds the project's preview file and `export const Inline<n> = meta.story({ render })` to what the compiler wrote. So it has a story page, an entry module and a height like any story, the server's browser runs it, and a static build bundles it, all without a line that knows about docs.
- **Neighbouring pieces are one story**, so one frame: three components and a `<style>` under each other share a document.
- **HTML that is written out is prose.** MDX has no HTML, only JSX, so `<br />`, `<kbd>` or a `<details>` with Markdown in it are written as JSX and are no code of the author's. An element with a lowercase name and attributes that are written out is prose when Markdown could have said it: when the sanitiser, which all prose goes through, leaves it as it is. A `style`, a class, a `<script>`, a prop that is an expression or a component inside make it the author's own, for a frame.
- **A block's props are data.** A literal is itself. Something the file imports is a reference: `of={HeaderStories.LoggedOut}` is that story, `of={HeaderStories}` those stories' component, `of={Header}` the file and the export. Nothing is run to find out.
- **A page says what it is with `<Meta>`.** `<Meta of={HeaderStories} />`: the docs page of that component, under it in the sidebar, where the page that the tag `autodocs` generates would be. `<Meta title="Guides/Start" />`: a page of its own. Neither: a page named after its file.

**The blocks** are the docs addon's (`packages/addon-docs`). `src/blocks.ts` lists them with their props, for the author's editor; that module is never run. A block has two halves: `src/api.ts` makes of its name and props what it shows, on the server, inside the one answer of the page (`docs/<docs id>.json`), and `src/docs.tsx` draws that.

| Block | Shows |
| -- | -- |
| `Meta` | Nothing: it says what the page is |
| `Title`, `Description` | The page's name, and the component's doc comment (or a story's, or another component's, with `of`), read as Markdown |
| `Primary`, `Canvas`, `Story` | A story in a frame: the first of the component, one that `of` names with its code under it, or one with nothing around it |
| `Source` | A story as it is written, or any code |
| `Controls` | The controls of a story, which change that story wherever the page shows it. They are the Controls panel's own (`turbobook-addon-controls/story`). |
| `ArgTypes` | A component's props, as a table |
| `Stories` | Every story of the component, each under its name and its doc comment |

**The page a component gets without anyone writing one** (`autodocs`) is the same list of parts, written down once in `src/api.ts`: `Title`, `Description`, `Primary`, `Controls`, `Stories`. There is one way a docs page is made.

**The server's HTML is the whole page.** Prose, every block with what it shows, and every frame at the height its story has: the first screen below is the page before any script ran. What comes after is the stories in their frames. Nothing on the page moves when they arrive (`tools/shift.ts --docs /docs/example-header--docs`: no layout shift).

**A story on a docs page is shown, and not played.** Its frame is the story's page with one more word in its URL, the global `shownOnly` (`SHOWN_ONLY` in the contracts): no play function, no `afterEach`, so no check of an addon either, and none of what those need is loaded. As in Storybook, and for what was measured here: a play function that focuses an element scrolled the whole page to its frame (a page of ten frames, six of them stories that play, was 3,000 px down after load), and every frame ran the accessibility check for a result that no docs page shows. The link above a story opens its own page, where it runs as always.

**In dev a save shows without a reload.** The prose and the blocks: the page's answer is asked again, by the change key `docs:<id>`, and only that answer. The author's JSX: its frame takes Vite's hot update, as for any story file. A new piece of JSX is a new frame. `tools/docs-check.ts` saves all three and looks that neither the manager nor the frame was loaded again.

**What is wrong is said on the page**, where the piece stands, with the line, and the rest of the page is shown:

```
<Story> on line 30 is inside something else. A block is drawn by the manager, so it stands on its own in the file:
not inside your own JSX, which runs on a story page, and not inside a sentence, a list or a quote.

<Canvas> on line 12: its prop `of` is `pick()`, which is neither a literal nor something this file imports.
A block is drawn by the manager, from data, and none of this file runs there.
```

**JSX inside a sentence** takes its paragraph with it into a frame, since the paragraph is then the author's code. The server warns, with the line. On the story page only what Markdown made is styled as docs text, element by element (`src/shared/prose.css`, which the manager uses for a whole page): the author's components there look as the app makes them look.

**What it costs**, on the static build, against `main` before this, where the same page was Markdown read as data. `pnpm node tools/docs-cost.ts <base> <page>`: the median of 9 loads in a browser with nothing cached, bytes over the wire. All of it is in `tools/results/docs-cost.json`.

| The Introduction page | `main`: Markdown | Now: MDX, with one piece of JSX added |
| -- | -- | -- |
| The page's HTML | 11.0 KB | 11.4 KB |
| The manager's requests, and their bytes | 9, 355.3 KB | 9, 356.6 KB |
| Of that, JavaScript | 236.0 KB | 236.4 KB |
| Frames | 1 | 2 |
| Files the frames fetch, and their bytes | 13, 245.5 KB | 16, 67.4 KB |
| The text is painted | 40 ms | 40 ms |
| The stories in view are shown | 88 ms | 91 ms |
| Their runs are over | 159 ms | 91 ms |
| Layout shifts | 0 | 0 |

- **MDX costs the manager 0.4 KB of JavaScript** and no request: the compiler runs on the server, and the page's content travels in its HTML.
- **A piece of the author's JSX costs a frame**: 4 files and 4.6 KB of its own (among them its page, its entry and the file's module), next to what any story page loads, and no time that this measures: 88 and 91 ms are one frame of the screen apart.
- **The frames fetch 178 KB less and their runs end sooner**, because a docs frame no longer loads and runs the accessibility check. While it still did (`tools/results/docs-cost-tested.json`): 17 files and 250.1 KB, runs over at 168 ms.
- **A page of many frames**: the written page of Header, 6 frames with all of them in view, has its stories shown at 117 ms; the generated page of Swatch, 24 frames, at 183 ms, where `main` has 180 ms and the runs over at 425 ms. No task on the page's thread, which the manager and its frames share, was longer than 50 ms.
- **A generated page's HTML grew**: Button 11.0 to 13.7 KB, Swatch 12.7 to 14.9 KB. The rows of its controls and the code of every story are data of the page now.
- **What the accessibility check cost a docs page**, before a docs frame stopped running it: 183 KB once, and about 11 ms of the shared thread per frame. The runs of 6 frames were over at 238 ms with the addon and 112 ms without, those of 24 frames at 445 ms and 179 ms.

**Where it breaks with Storybook's MDX**, on purpose:

- A block cannot be inside the author's JSX, nor the author's JSX inside a block. So no `<Canvas>` in a grid of your own, and none of the blocks that wrap your components (`IconGallery`, `ColorPalette`, `Unstyled`).
- A block's props are literals and imports. No `of={stories[0]}`, no function, no `parameters.docs` that is code.
- The blocks are imported from `turbobook-addon-docs/blocks`. `real/.storybook/main.ts` points that at Storybook's own, so both read `host/src/stories/*.mdx`.
- A component has one written page: a file with `<Meta of>` and the tag `autodocs` in the story file is an error in Storybook, and here the written page is taken.

**To know.**

- **A frame's height is what the server's browser measured, for a run that played.** A story that grows while it plays (12 of the 68 here) therefore has a frame on a docs page that is taller than the story it shows: 46 px of white under `Fixture/Notice`'s stories. Never shorter, and nothing moves. Where a frame's height comes from is being decided apart from this piece; it is in one place, `Frame` in `src/docs.tsx`.
- Markdown in a frame is in the system's font: the manager's own font is a file of the manager.
- An MDX file that does not parse leaves the index as it was, with the reason in the terminal, like a story file that does not parse. Its page shows what it last was. A file that never parsed has no page yet, and when there is no index to keep (at startup, in a build) the reason is the answer.
- **The transform takes every MDX file under the `stories` globs**, in the app's own Vite pipeline, and the default globs now have `src/**/*.mdx`. An app that renders MDX files of its own names other globs for its docs pages: such a file would reach the app as the module of a story page, which draws nothing.
- An inline story is a story to the server too: its browser runs it, with the accessibility check, and its status is kept. Nothing shows that status.
- The module code of an MDX file is JavaScript, not TypeScript, as in MDX itself.
- Another addon can name a blocks module in its manifest, and the split then sends its elements to the manager. Only the docs addon's own are drawn there.

Not there: `Subtitle`, `Markdown`, `Unstyled` and the blocks for design tokens (`ColorPalette`, `IconGallery`, `Typeset`), a table of contents, anchors on headings, GitHub's Markdown (tables, task lists), coloured code, a second written page per component (`<Meta name>`), and the zoom and reload buttons of a canvas.

`host/src/stories/Introduction.mdx` is a page of its own, `Header.mdx` a component's page with every block and JSX in a sentence, `Notice.mdx` a page of stories that play. `tools/docs-check.ts` checks them, in dev and with `--static`, and `packages/turbobook/plugin/mdx.test.ts` holds the rules of the split.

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

Everything to edit is in `tools/screens.ts`:

- **A screen** is a name, where it is on each side, and optionally steps (click, hover, fill, scroll to, press a key) and a size. Start the name with the part of the UI it is about. The URLs of the prototype are made in one place there, `story` and `docs`.
- **A landmark** is a name and a Playwright locator, one for both sides when the prototype gives the part the role and the accessible name the real one has. When you build a part that was not found, this is where you say how to find it.

To click around in the real Storybook on these stories: `pnpm --dir real dev` (port 6741, or `REAL_PORT`).

**The stories and the docs pages are shared, two things are not.** A story file imports `turbobook/test` and `.turbobook/preview`, and a docs page imports its blocks from `turbobook-addon-docs/blocks`; for the real Storybook, `real/.storybook/main.ts` points those at Storybook's own. So `host/src/stories/*.mdx` is read by both. What exists twice, and has to be kept in step by hand:

- the preview file: `host/.turbobook/preview.tsx` and `real/.storybook/preview.tsx`, which also lists the addons and declares the theme menu (the prototype declares that in `host/vite.config.ts`). The real one also puts `expect` in the context of a play function, where the prototype has it;
- the story globs and the addons: `host/vite.config.ts` and `real/.storybook/main.ts`. Both have an accessibility addon, and a story's `parameters.a11y` means the same to both;

The run starts by saying whether the prototype has a page for every story and docs page of the real one. It does not check the other way round.

The stories under `Fixture/` are there for this comparison. `EveryControl.stories.tsx` has an arg for every type of control; the panel shows four rows at a time, so the `controls-every-type-…` screens scroll through them. `Counter.stories.tsx` sits deep in the tree, has tags, a play function that passes, one that fails, and a story that throws. Its play functions use plain DOM and `throw`, which both Storybooks have, and click through the context's `userEvent` where there is one, so that the real Interactions panel has a step to show.

Known limits: date and file inputs show in the language of your Chrome, on both sides alike. The docs landmarks are a first pairing: the real Storybook draws a docs page in a frame, the prototype draws it itself.
## Reports: what a story says once it has run

The server reads the list of stories from their source text: ids, titles, names, tags. It cannot read a story's values that way. Args that are spread, imported or computed, the layout a story composes, the toolbar menus of the preview file and a story's height exist once the story has run in a browser. So the server has a browser of its own.

- **A report** is a fact a run of a story states: `core/prepared` (its args, argTypes and parameters as its code composed them), `core/height`, `core/render` (how the run ended, and whether it was the play function that failed), `core/project` (what the preview file declares), `core/test` (how the story's test went, with its steps), and what an addon's half on the story page reports, such as `a11y/result`. The shapes are in the contracts. What a play function did step by step is a stream, `core/steps`, and stays in the tab; `core/test` is the same steps once more, when they are complete.
- **The collector** (`plugin/collector.ts`) runs each story once, in the Chrome that is installed, as a page of its own, and hears what the page posts. The dev server starts it after it is up. The static build uses the same one over the files it just wrote. Without Chrome, both go on without reports: pages are then served without a story's values, its height and the toolbar menus.
- **Only runs the server started write these.** A tab's own reports stay in the tab.
- **A report is valid for one revision** (`plugin/revisions.ts`). The revision of a story is a hash over everything its story file loads, read from Vite's module graph without running any of it. Every module counts by what Vite compiled it to, which is the code a browser is served at that moment; nothing below a stylesheet is looked at. A report of another revision is never served. A read that needs one asks the collector, waits at most 400 ms, and answers without it after that. The 400 ms start when the collector's browser is up and has run its first story, so the first page after a cold start waits for that (about a second, once) and is as complete as every later one.
- **The reports are kept** in `node_modules/.cache/turbobook/reports.json`. After a restart the server computes the revisions again, and every report that still matches is used as it is.
- **The change signal** (`plugin/signal.ts`, server-sent events on `/_events`) tells an open manager what changed: `{ epoch, key, paths }`. The keys are `index`, `project`, `statuses`, `story:<id>`, `docs:<id>`, `component:<file>` and `link`. The server learns which keys an answer is computed from while it makes the answer, so a signal names the answers to ask again, by their addresses (`paths`), and a manager keeps no record. It asks again for the ones it holds: at once when they are on screen, and otherwise when they are next shown. A page says where the signal was when it was made (`?after=`), so it hears what changed since and nothing of before; a connection that dropped gets what it missed when it connects again.

What the server can say, and which keys each depends on (in `plugin/server-api.ts`, apart from how it is served). An endpoint is handed these as `c.var.turbobook`; the addresses the manager reads are in [The manager's data](#the-managers-data).

| | Depends on |
|---|---|
| `index()`: the list of stories and docs pages | `index` |
| `story(id)`: the entry, its revision and the valid reports of its last run | `story:<id>`, `index` |
| `docs(id)`: a docs page with its parts, as the split made them of its MDX file | `docs:<id>`, `index` |
| `markdown(text)`: Markdown as the HTML it stands for. The server has the compiler; an endpoint is linked without one | nothing |
| `statuses()`: the status of every story that has one | `statuses`, `index` |
| `project()`: what the preview file declares, and the toolbar made of it | `project`, `index` |
| `component(ref)`: a component's props and description | `component:<file>` |
| `declared()`: the toolbar's tools and the initial globals, declared in Node | nothing: it changes when the server starts again |

`turbobook({ collector: false })` turns the background browser off; `collector: { concurrency: 2 }` runs fewer stories at a time (4 by default, 8 in a build). `strict: true` makes the static build fail when a story does not pass its run (it fails, it does not run to its end, or it reports an error) or when no browser starts; the build is written whole all the same. Without it a story that fails is a warning. A story tagged `!test` may do any of those, as in Storybook: it is not a test.

What is not there yet:

- Without Chrome the first HTML has none of what a story reports. The tab fills in what its own story page says: the Controls and Actions panels get their values a moment after the story has run, and a docs frame that is out of sight gets its height.
- Nothing reads `project()`: the toolbar is declared in Node. It has no address in the API.
- All stories of one file share a revision, so an edit to one of them runs its siblings again.
- A stylesheet that changes for every story (one new Tailwind class in a shared sheet) changes every story's revision.
- A file a story reads without importing it (a `fetch('/data.json')`, an asset named in CSS) is not part of its revision.
- Component meta comes from TypeScript's types, which follow imports Vite's graph does not have. So a save of any script file asks again for the meta that was handed out.

## Measure it

```sh
pnpm node tools/measure.ts http://localhost:6701 static  # HTML without JavaScript, request waves, JavaScript bytes
pnpm node tools/profile.ts http://localhost:6701/story/example-button--primary/controls --label static --net fast4g
pnpm node tools/docs-measure.ts http://localhost:6701    # a docs page with 24 story frames: timing and memory
pnpm node tools/link-time.ts                             # how long the manager takes to link
pnpm node tools/save-to-seen.ts http://localhost:6700/__turbobook   # from saving an addon file to seeing it
pnpm node tools/generate.ts 2000 && (cd generated/large && npx vite build --mode turbobook)
pnpm node tools/story-switch.ts http://localhost:6700/__turbobook    # a story switch, click to rendered: in place, or --no-navigation for a fresh page each time; --docs for a docs page
pnpm node tools/heavy-preview.ts 1000 && (cd generated/heavy && npx vite --port 6712 --strictPort)   # a host with 1,000 modules behind its preview file, to measure against
pnpm node tools/story-proposals.ts http://localhost:6700/__turbobook   # a story that changes its own args: typing in a controlled input, a proposal against a newer value, a drag (--video <dir> records it)
pnpm node tools/navigation-budget.ts http://localhost:6700/__turbobook --browser webkit   # do a page and its frames share one budget of navigations?
pnpm node tools/serve.ts generated/large/turbobook-static 6701 & pnpm node tools/sidebar-scale.ts http://localhost:6701   # the sidebar with 2,000 stories
pnpm node tools/generate.ts 2000 && pnpm node tools/collector-measure.ts generated/large 6790   # what the background browser costs: start, per story, memory, a save
pnpm node tools/run-cost.ts host/turbobook-static       # what a run of a story costs on a build: JavaScript per story page, first paint, when the run is over, and the server's browser over every story
```

Results of the runs in the report are in `tools/results/`; those of the story page in `tools/results/story-page/`.
