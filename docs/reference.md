# How each part works

The detail of each part of Turbobook, written by whoever built it. The explanation of the architecture is the [README](../README.md): read that first. This page is for someone who works on a part or writes an addon. How to run and check the repository is in [development.md](development.md).

**The contracts.** Everything that crosses a runtime boundary is typed in [packages/turbobook/src/shared/contracts.ts](../packages/turbobook/src/shared/contracts.ts): page state and both URL formats, the story page protocol, reports, the index and a prepared story, the change signal, what an endpoint is handed, and what an addon declares. How the manager reads the server is not a shape of our own, so it is not in that file: see [The manager's data](#the-managers-data). Import the contracts as `turbobook/contracts`, in the plugin, the manager, the story page and an addon alike. The file has no imports, so it pulls no runtime's code into another. `pnpm test` runs its checks. The file also declares shapes that are not built yet.

- [The manager's data](#the-managers-data)
- [The command line and the Node SDK](#the-command-line-and-the-node-sdk)
- [The shell](#the-shell)
- [The sidebar tree](#the-sidebar-tree)
- [The toolbar](#the-toolbar)
- [Controls](#controls)
- [The session](#the-session)
- [The story page](#the-story-page)
- [A story of a whole app: TanStack Start on Cloudflare](#a-story-of-a-whole-app-tanstack-start-on-cloudflare)
- [A play function is a test](#a-play-function-is-a-test)
- [An addon on the story page](#an-addon-on-the-story-page)
- [Accessibility](#accessibility)
- [The Interactions panel](#the-interactions-panel)
- [Docs pages](#docs-pages)
- [Reports: what a story says once it has run](#reports-what-a-story-says-once-it-has-run)

## The manager's data

The manager reads the server through a JSON API. Three libraries do the work, each as it comes:

- **Hono for the endpoints.** An endpoint is a route of a Hono app, and its path is its address: `<base>/api/story/<id>.json`. The dev server answers it, and a static build writes every `GET` as a file at the same address. So the manager, `curl` and an agent read the same thing in the same way, with a server or without one. An address is a path and never a query: a file server ignores a query.
- **TanStack Router for the pages.** The server and the browser make the same router from the same route table (`src/manager/router.tsx`). A route's loader is ordinary code that runs on both sides: on the server it asks the API inside the same process, in the browser it fetches.
- **TanStack Query for the answers.** A loader makes sure an answer is there (`queryClient.query(…)`) and a component reads it (`useSuspenseQuery(…)`), both with the same words, so it is fetched once however many ask. The answers a page was rendered from travel inside the page: the browser starts with them and fetches nothing again. An answer is kept until the server says it changed.

One function ties them together, `read(endpoint, args)` in `src/manager/read.ts`: a call of the typed client, as query options. The key of a read is its address.

```ts
const story = (storyId: string) => read(api().story[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) =>
  context.queryClient.query(story(params.storyId));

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

| Address                         | Answer                                                                                                                                                                               | Changes with                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `sidebar.json`                  | Every row of the sidebar, in reading order: `[id, name, type, depth, tags?]`                                                                                                         | `index`                                                                          |
| `statuses.json`                 | The status of every story that has one: the worst among what its last run reported                                                                                                   | `statuses`, `index`                                                              |
| `found.json`                    | What the kept runs found, by kind of fact: the worst status among the stories, how many stories have an error or a warning there, and the first of them                              | `statuses`, `index`                                                              |
| `tests.json`                    | The run of stories someone asked for: `{ total, done, running, ms?, watching, error? }`                                                                                              | `tests`                                                                          |
| `tools.json`                    | What the toolbar takes from the preview file, read from its text: the project's own tools (its `globalTypes` with a toolbar), its `initialGlobals`, and what could not be read there | `project`                                                                        |
| `story/<story id>.json`         | A story: its entry in the index, its revision, and what its last run reported about it (`prepared`, `status`, and the status and count of every fact that has one, `facts`)          | `story:<id>`, `index`                                                            |
| `interactions/<story id>.json`  | Interactions: the steps of the story's test as its last run left them, and what that run failed with                                                                                 | `story:<id>`, `index`                                                            |
| `a11y/<story id>.json`          | The Accessibility addon: what the check found in the story's last run                                                                                                                | `story:<id>`, `index`                                                            |
| `controls/<story id>.json`      | Controls: the rows of the table, the story's own args, the component's props                                                                                                         | `story:<id>`, `component:<file>`, `index`                                        |
| `docs/<docs id>.json`           | Docs: a docs page as data, with what every block on it shows                                                                                                                         | `docs:<id>`, `index`, every story on the page, `component:<file>`, `file:<file>` |
| `file/<story id>.json`          | The project's own addon (`host/addons/file`): where a story comes from                                                                                                               | `index`                                                                          |
| `components.json`               | Every component that has stories: its id, title, file and stories                                                                                                                    | `index`                                                                          |
| `component/<component id>.json` | A component as one needs it to use it: description, props, how its story file imports it and what that file starts with, and every story with its code and how it last ran           | `index`, `component:<file>`, `statuses`, `file:<story file>`                     |
| `openapi.json`                  | The catalog: every route that has a summary, as OpenAPI 3.1. See [The command line and the Node SDK](#the-command-line-and-the-node-sdk)                                             |                                                                                  |

Two more answer only on a server that stays, so a static build has no file for them and its catalog leaves them out: `changed.json` (the stories that are tests whose source changed since their last run, with what that run said, and those that never ran) and `picture/<story id>.json` (a PNG of the story as its last run with pictures left it).

**Every address also answers as text** for a reader: at the same address with `.md`, or asked for with `Accept: text/markdown`. A route says how its answer reads by setting `text` in its handler (`c.set('text', () => …)`); one that does not is read as its JSON, in a code block, and an error as its message. After the text come the other tools with the same parameter ("Also for this story: `a11y/<id>` …"), so an addon's address is named on every story. A static build writes the text of every tool next to its JSON. `src/server/text.ts` has the helpers.

What is not there answers `404` with `{ "message": "There is no story …" }`, and the route that asked shows the message where its page would be. A file server has no such words: there the route says which address has no answer.

**A page carries the answers it shows, with two exceptions.** The sidebar's rows and the statuses of the stories would make every page grow with the number of stories. So the server draws the sidebar from `sidebar.json` and `statuses.json`, and a page of a static build carries the rows it shows only as its HTML (`fetchedByTheBrowser` in `read.ts`; TanStack Query's `shouldDehydrateQuery` leaves the two out of the data a page comes to life with). The page tells the browser to preload them next to its scripts, the browser asks for them as soon as its script runs (`client.tsx`, before `hydrateRoot`), and the page comes to life once they are here: the shell reads them with `useSuspenseQuery`, React keeps the server's HTML until then, and the browser draws the same rows from them by the same rules. Asked for only when React comes to the shell, they made the sidebar answer later than the story's page, which runs in the meantime. Those are the two requests for data on a page load. A static build's files do not change, so what the browser fetches is what the page was drawn from. A dev server's answers do (a run ends, a story file is saved), and React does not repair a page that differs from what it comes to life with: an attribute stays as it was, and a row that differs redraws the whole document. So a page of a dev server carries the two lists, like every other answer, and the change signal tells it what changed after.

**When something changes** in dev, the server's change signal names the answers that were computed from it, by their addresses (see [Reports](#reports-what-a-story-says-once-it-has-run)). The manager asks again for the ones it holds and for nothing else: a story file that is saved asks again for that story and its panel, a status that changes for `statuses.json`. The loaders of the open page run again with it, so a story that was removed becomes its page's message, and a page that had nothing to show (a story file did not parse when the server started) shows itself once the file is right, without a reload.

**Three writes**, each a `POST` with JSON that answers with what `tests.json` is after it. They need a server that stays, so a static build has none and its UI offers none. See [The test widget](#the-test-widget).

| Address            | Body                                                                                    | What it asks for                                                                                                                                                                                                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/run.json`   | `{ "storyIds"?: string[], "files"?: string[], "pictures"?: boolean, "wait"?: boolean }` | A run of these stories, of the stories of these files, or of every story. It answers when the run is over, with how each story came out (`stories`: its status, the status it had before, and what a failure failed with); `wait: false` answers at once, as the test widget asks |
| `tests/stop.json`  | `{}`                                                                                    | The run stops. It answers when the run is over                                                                                                                                                                                                                                    |
| `tests/watch.json` | `{ "watching": boolean }`                                                               | Watch mode, on or off                                                                                                                                                                                                                                                             |

A write is for a page of this server, and for a command line: `hono/csrf` refuses a form of another site, which is what a `POST` without a JSON content type is.

### What an addon author writes

An addon is a function that returns its Node half, as a Vite plugin is, and up to two more files, one per runtime: a manager entry and a preview entry. The Node half names its manager entry by address, and holds its endpoints, which run in Node, as a value. Its preview entry it does not name: the preview file imports that.

```ts
// addon.ts: Node, imported by vite.config.ts.
import type { Addon } from 'turbobook/vite';

import api from './api.ts';

export default function controls(): Addon {
  return { name: 'controls', manager: new URL('./manager.tsx', import.meta.url), api };
}
```

```tsx
// manager.tsx: the manager's graph. Plain imports of its panels.
import { defineManagerAddon } from 'turbobook/manager';

import ControlsPanel, { loader } from './panel.tsx';

export default defineManagerAddon({
  panels: [{ name: 'controls', title: 'Controls', component: ControlsPanel, loader }],
});
```

```ts
// api.ts: Node. The path is the address: <base>/api/controls/<story id>.json
import { createApi, everyStory, missing } from 'turbobook/server';

export default createApi().get('/controls/:storyId', everyStory, async (c) => {
  const story = await c.var.turbobook.story(c.req.param('storyId'));
  if (!story) return c.json(missing(`There is no story "${c.req.param('storyId')}".`), 404);
  const component = story.component && (await c.var.turbobook.component(story.component));
  return c.json({
    ...controlsOf(component?.props ?? [], story.prepared),
    props: component?.props ?? [],
  });
});
```

```tsx
// panel.tsx: the manager, on the server and in the browser
import { api, read, useParams, useSuspenseQuery, type LoaderArgs } from 'turbobook/manager';
import type server from './api.ts';

const controls = (storyId: string) => read(api<typeof server>().controls[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) => context.queryClient.query(controls(params.storyId));

export default function ControlsPanel() {
  const { storyId } = useParams();
  const { data } = useSuspenseQuery(controls(storyId));
  return <ControlsTable rows={data.rows} … />;
}
```

A project lists the addon as an imported call: `turbobook({ addons: [controls()] })`. Controls itself is core and listed nowhere.

- **`name`** is the first part of what the addon calls its own: its addresses (`api/controls/…`) and its reports (`a11y/result`). Two addons of one name stop the server, and so does a name the core answers at (`story`, `tools`).
- **The manager entry is named by its address**, `new URL('./manager.tsx', import.meta.url)`, because Node must not load it: it is the manager's code. A file that is not there stops the server, naming the addon and the file. It is the one address of an addon.
- **The manager entry** (`defineManagerAddon`) has `panels`, `pages` and `tools`, each with plain imports of its components. The plugin links every addon's manager entry into the one manager build, so its tabs and tools are in the first HTML. Two addons with a panel, a page or a tool of one name stop the server, and the message names both. The same in dev stops nothing: the link before it stays, and the terminal says why.
- **The endpoints are the app itself**, imported by the Node half (or written in it), and run in Node with the rest of `vite.config.ts`, in the process of the dev server or of the build. Something that is not an app stops the server. **An addon starts its paths with its own name**: one that does not stops the server.
- **A change to the endpoints is a change to the config.** Vite bundles a file of the project with the config and starts the dev server again when it changes, in under a second: so for an addon in a folder of the project. A package it leaves to Node and does not follow, as for any Vite plugin from a package: after a change to an addon package's endpoints, start the dev server again by hand. Under Vite's `native` config loader, which Vite plans to make its default, Node loads it all, and Vite follows no file of it.
- **`c.var.turbobook`** is Turbobook's own data: the index, a story with what its last run reported, a component's meta.
- **Chain the routes** (`createApi().get(…).get(…)`): the type of the chain is what the client reads.
- **A route with a parameter says which ids there are**, so a static build can write its answers: `everyStory` for `:storyId`, `everyDocsPage` for `:docsId`, Hono's `ssgParams` for anything else. A build stops when a page asked for an answer that no file was written for.
- **A panel has a name, a page has a path.** The panels of a story are one route, and the manager's query says which is open: `<base>/story/<id>?panel=accessibility`. The first panel is open when the URL names none (or one the project does not have), and is never written. Its loader runs when that panel is the open one, and only then; a change of args or globals asks for nothing again (the route's `loaderDeps` is the panel alone). A page is a route of its own: `pages: [{ path: 'docs/$docsId', component, loader }]`. Only a path is a file of a static build.
- **A tab can say how it went** without its panel being open: `fact: reports.test` (an imported report definition) on a panel, and the tab shows that fact's `count` in the colour of its `status`. The story's own answer carries those two for every fact (`facts`), so it is in the first HTML and costs no request; the story page of the tab says the newer one. A panel may show a fact of any addon of the project: a report starts with the name of its addon. The fact is what the panel is about: the menu of a story and the test widget list the panel by it too.
- **A panel without a fact can count on its tab** with `badge`, a component that draws a `TabBadge` from what the page already has: the Actions panel counts the calls of the story's newest run in this tab, the ones its log lists (`useStream(actionCalls, storyId)`); a new run (a change in Controls) starts again at none, where Storybook counts on until the story changes. A panel has `fact` or `badge`, not both (the type says so), and a badge has no loader: what a tab says costs no request on any page. So Controls has no count, unlike Storybook's: its rows are in `controls/<id>.json`, which only its own panel asks for, so a page opened on another panel would ask for it just for one number.
- **Tabs that do not fit scroll**, with a button at the side that has more, as in Storybook. The list is a CSS scroll-state container (`@container scroll-state(scrollable: right)`), so the stylesheet shows the button that fits from the first layout, without JavaScript and without measuring; a browser that cannot ask shows a thin scrollbar instead.
- **A panel can read the core's answers** with `api()`: the Actions panel reads `story/<id>.json`, which the story's page has asked for already, so it costs no request and has no endpoints. A call there opens as in Storybook's inspector (the platform's `<details>`, one line per item, and so on down; it starts closed, where Storybook opens the first level), and the same call in a row (the same action with the same values) is one line with how often.
- **A loader's return value is not kept.** A component reads the same answers from the cache. An answer a component reads and no loader asked for is fetched after the page has come to life: the dev server warns about such a page, and a static build stops on it.
- **The parameters of a path are text**: `params.storyId` in a loader, `useParams().storyId` in a component. The router learns an addon's routes when it runs, so it cannot check their names.
- An addon needs none of this: `packages/addon-outline` is a tool in its manager entry and a hook for the story page.
- **Code for the story page** is its preview entry, which the preview file imports: see [An addon on the story page](#an-addon-on-the-story-page).
- **A change to an addon's Node file** (`addon.ts`) is a change to the config too, the same as its endpoints.
- **A docs component** is exported by the project's manager file, `.turbobook/manager.tsx`: see [Docs pages](#docs-pages). One from an addon's manager entry is not drawn yet.
- **The project's brand** is that file's default export, Storybook's `manager.ts` in shape: `export default defineManager({ brand: { title, url, image, target } })` of `turbobook/manager`, Storybook's `brandTitle`, `brandUrl`, `brandImage` and `brandTarget` without the prefix. The image is a real import (`import logo from './logo.svg'`), which the manager's link builds as a file of its own, named from the base. With an image the sidebar's top shows the image, whose text is the title; with a title alone, the title as text; with neither, Turbobook's logo. It leads to `url`, in a new tab unless `target` says otherwise, or to the manager's home without one (or with Storybook's `'./'`). Every page's title ends with the brand's title. A file without a default export, or no file, keeps Turbobook's. The file is in the server's render of every page, so it must not touch `window` or `document` when it is imported.

### What is still ours

The story page and its protocol, the session, the reports and the runs through Vitest, and the link that builds the manager are Turbobook's own, as before. Of the manager's data, this is what is not a library: `read()` and the client's base (`src/manager/read.ts`), the route table from the manager entries (`src/manager/addon.ts`, `router.tsx`, `plugin/addons.ts`), the two entries (`client.tsx`, `server.tsx`), and the change signal (`plugin/signal.ts`).

## The shell

Sidebar, toolbar, canvas and addon panel. The toolbar is above every page: a story, a docs page, a settings page, an addon's page, an error. The sidebar and the panel can be dragged to another size, the panel sits at the bottom or at the right, and each part can be hidden (`alt S`, `alt A`, `alt T`; `alt D` moves the panel, `alt F` is full screen: sidebar and panel both hidden).

- **What a browser remembers is on `<html>`**, as `data-` attributes and CSS variables, and the stylesheet does the rest. A script in the head puts it there from local storage (`turbobook:layout`) before the first paint. React never renders it: the server's HTML is the same for everyone, and a button that depends on the layout exists once per state, with the stylesheet showing the one that fits (the `nav-hidden:`, `panel-right:` and `full:` variants, and `panel-away:` and `on-canvas:` for a button that depends on what the page has).
- **Below 600 px the sidebar and the panel are drawers.** They are the same two elements, laid out by the stylesheet as sheets that slide up over a dimmed page; from 600 px up (`wide:`) as part of the page. Which drawer is open is one more attribute on `<html>` (`data-drawer`), not remembered. They are deliberately not native popovers: the UI library's menus and tooltips are portaled to `<body>`, and would open underneath an element in the top layer.
- **An address that is not there keeps the shell.** The dev server renders the manager with "There is no such page" where a page would be, with a 404. A static build writes the same page as `404.html`, which a static host serves for an address it has no file for (Vercel, Netlify, GitHub Pages and Cloudflare Pages do so without a setting, and `tools/serve.ts` does too). The page then looks at its address itself: a story that is not in the build says so in its own place.
- **Every route shows its own problem** (`components/error-page.tsx`). A story that does not exist, a panel that throws, a loader that fails: the problem takes the place of the part that has it. What the server says is not there (a 404 of the API) is a headline in its own words; a failure is the error under one. A part that throws while the server renders it is left to the browser, which shows the error in its place once the page has come to life. A static build stops on any of them, and names the page, instead of writing the error into it.
- **A story file that is broken** shows its error on the story's own page, in the canvas. The index stays as it last was until every story file can be read again, so the sidebar keeps working while a file is being edited.
- **Shortcuts** are a list of plain data in `shortcuts.ts`. The component that owns the state supplies the action with `useShortcuts`; the root route has the one key listener.
- **The settings menu shows and hides the parts** too, as in Storybook: "Show sidebar", "Show toolbar" and "Show addons panel", with a check while a part is shown. They run the same shortcuts. The menu reads the layout from `<html>` while it is open (`useShown` in `layout.ts`); the server's HTML has no menu open, so it needs to know nothing.
- **The keyboard reaches every part.** The first stop of the Tab key is "Skip to content", seen only while it has the focus, which leads past the sidebar to the page. `1`, `2` and `3` move the focus to the sidebar (its row that is the stop for the Tab key), the canvas (the story's frame) and the panel (its open tab), as in Storybook, and show a part that is hidden first; on a narrow screen they open its drawer. A key pressed in the story's frame reaches them too, and only from a frame the manager holds: the same message from any other window does nothing.

## The sidebar tree

`components/sidebar/tree.tsx` and its part of `sidebar.css`. The rules for which rows a page shows are in `shared/tree.ts`, and are tested on their own (`shared/tree.test.ts`).

- **A row is one element**: a link (a page) or a button (a branch). Its icon, chevron and guide lines are CSS, and its indent is a number it carries (`--depth`), so any depth is indented.
- **To a screen reader it is a tree** (`role="tree"`, rows are `treeitem`): a row has a level and a place among the rows under the same branch ("2 of 5"), a branch is open or closed, a page is selected or not. One row is a stop for the Tab key; the arrow keys, Home and End walk the rows, right and left open and close or step in and out, Enter and the space bar open a page. A check finds a row as `getByRole('treeitem', { name })`.
- **A row says how its story's last run went**: a mark at its end. A story shows its own status, a component and a group the worst among the stories below them, and a section nothing. An error and a warning show at all times, and the name of the row has their colour, as in Storybook. A story that passed is quiet: its green check shows while the pointer or the keyboard is on the row. After a run of every story nearly every story has passed; a check on every row would say nothing, and would bury the two rows that need someone. The status is also what a screen reader is told (`aria-description`). See [Statuses in the sidebar](#statuses-in-the-sidebar).
- **Which stories have a row is said with Storybook's own tags.** The index combines a story's tags as Storybook does (`combineTags` in the contracts): every story starts with `dev` and `test`, then come the `tags` of its preview file (`definePreview({ tags: ['autodocs'] })`, read from the file's text), of its meta and its own, and `!tag` takes one away; the last word counts. `!dev` leaves a story out of the sidebar: it keeps its address and its test. `!test`: it is not a test ([The test widget](#the-test-widget)). `screenshot` is Turbobook's: a story that has it is compared with its picture, and `turbobook({ screenshots: true })` gives it to every story first, so `!screenshot` takes it away. `autodocs` asks for a generated docs page of the component, and `!autodocs` leaves a story off it: when a story of a component has `autodocs`, a list of its stories (the generated page, `<Stories />` on a page someone wrote) shows only those that have it, as Storybook's `Stories` block does. The page's own row follows the tags of the preview file and the meta, as in Storybook. A component with no page left in the sidebar has no row. The tag filter offers the tags someone wrote and `play-fn`, not Storybook's own.
- **The order of the rows** is the order of the `stories` patterns, and within one pattern by name; a title's pages are in the order of its file, its docs page first. (Storybook's, without sorters, is the order of the files.) A project changes it as Storybook's `main.ts` does: `turbobook({ storySorts: [...] })`, each a comparator of two entries (`SortEntry`, Storybook's `IndexEntry`), a sort object (`{ order, method, includeNames, locales }`) or an order, and each breaks the ties of those before it (`plugin/story-sort.ts`, a port of Storybook's). Every page is sorted, and a title stands where its first page is, and so does every branch above it, so what is under one branch stays together.
- **A page arrives with its selected row in the middle of the tree**, in every browser, and nothing moves afterwards. A script at the end of the tree's HTML does it, from the first layout and before the first paint (see `PLACE` in `tree.tsx`), and a `<link rel="expect" blocking="render">` in the head keeps a page that arrives in pieces from being painted before that script is there. It does not wait for the manager's JavaScript; with JavaScript switched off the tree stays at its top. CSS has a property for this, `scroll-initial-target`, but only Chromium knows it.

## Statuses in the sidebar

A story's status is the worst `status` among the facts of its last run on the server: a failed render, a test that failed, an accessibility finding. The server works it out (`statuses.json`), and the sidebar shows it in three places.

**A status is what a test found.** A story that is no test (tagged `!test`, as in Storybook, or the inline story of a docs page) has no status, also when its run failed: no mark, not in the test widget's counts, not in its lines. It keeps its facts, so its panels and the menu of its row still say what its run reported. One rule for dev, which runs only tests when someone asks, and for a static build, which runs every story so that every panel has what to show. The stories that fail on purpose to show how a failure looks are of that kind.

**The sidebar says what the server knows of the project**: every story as it is written, as Vitest ran it when someone asked for a run ([The test widget](#the-test-widget)). Before any run there are no marks. A panel shows the story that is on the page, as this tab ran it. With other args or globals the two are not the same story, and can say different things: the row keeps its status, and the panel says that its findings are of the page (see [The Accessibility panel](#the-accessibility-panel)). Nothing a tab runs changes a row.

**A status is of the story's current source, or it is not there.** The server keeps a run with the revision of what the story's page loads. When a file the story is made of changes, that run no longer counts: the row loses its mark until the story has run again, and the change key `statuses` then tells every tab to ask again. It runs again when someone asks for a run, and in watch mode by itself. Opening it runs it in that tab only. A static build has the statuses of the runs the build made, and they stay what they were.

- **The mark at the end of a row** (`.turbobook-mark` in `sidebar.css`). `rowStatuses` of `shared/tree.ts` says what each row shows: a story its own status, a component and a group the worst below, in the tree as it is filtered. The server renders the marks of the rows a page shows; the browser fetches every status next to its scripts and works out the same.
- **The filter**, in the menu next to the search field: "Errors" and "Warnings", above the tags, each with how many stories have it. What is chosen is in the URL (`?status=error,warning`), like the tags, so the server renders the narrowed tree and a link keeps it. A page is left when it has one of the chosen statuses and one of the chosen tags. **A tag or a status can be left out instead**, with the button that shows next to it while the pointer or the keyboard is on its line ("Exclude", and "Include" to ask for it again), as in Storybook. The URL says it the way a story's own tags do: `?tags=play-fn,!autodocs&status=!error`. A page is then left when it has none of what is left out; a page without a status has no error, so `!error` keeps it. A static build paints the whole tree first, as for the tags: a file server cannot read a query.
- **The menu of a story**: a press on its mark, or `⌘ ⇧ U` with the focus on its row. It says what the last run found, one line per panel that shows it (`Interactions 16`, `Accessibility 1`, in the colour of the status), and a line leads to that panel. With a dev server it also asks for a run of the story ("Run tests") and opens the story's file in the editor. It is one menu for the whole tree, and like the mark it says what the server knows: the `facts` of the story's own answer (`story/<id>.json`, which a link asks for when the pointer comes to it). With a dev server a component and a group have a menu too, at their mark: "Run 5 tests", a run of the stories below them.

**What is known is shown, and nothing moves when more arrives.** Nobody may have asked for a run of a story yet, and a machine without Chrome never runs one. A row then has no mark, and gets one when its status is in. The place of a mark is kept on every row that can have one, so no row moves and no name is cut off at another place.

Not there: a status on a docs page, the status of a search result, and `pending` (a story that waits for its run shows what it showed before).

`tools/statuses-check.ts` checks all of it, in dev and with `--static`, in Chrome and with `--browser webkit`. The project has no test that fails, so in dev the check writes one for as long as it runs (`Fixture/Fails Its Test`, removed when the check ends, also on an error or a signal it can catch, and ignored by git) and follows it to the mark, the counts and the line. A static build cannot have one (it would not build), and its red mark is what the sidebar's own stories draw. The rules themselves are in `shared/tree.test.ts`.

## The command line and the Node SDK

An agent, a person in a terminal and a program ask Turbobook what the manager asks, at the same addresses: `turbobook component/example-button`, or `connect()` of `turbobook/node`. Neither has a runtime or a store of its own: there is one server, and they reach it.

```sh
cd host
pnpm exec turbobook                                        # what there is to ask
pnpm exec turbobook components                             # every component, with its stories
pnpm exec turbobook component/example-button               # its props, its import, its stories with their code
pnpm exec turbobook tests/run files=src/stories/Button.stories.tsx   # runs them, answers when done
pnpm exec turbobook interactions/<story id>                # the steps of its test, and the one that failed
pnpm exec turbobook changed                                # the stories whose source changed since they ran
pnpm exec turbobook tests/run storyIds=<id> pictures=true  # and then picture/<id>: a PNG, saved to a file
```

**Three ways to reach a project, and it says which on stderr.**

| Mode       | When                                                                                                                                                                                                  | How                                                                                                                                                                                                                                                                                |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `attached` | A dev server of the project runs. It writes `node_modules/.cache/turbobook/server.json` (`{ url, pid }`) when it listens and watches, and takes it away when it closes. Or `--url` names a dev server | HTTP to that server. One request: about 0.3 s for a command, most of it starting Node                                                                                                                                                                                              |
| `local`    | No dev server runs                                                                                                                                                                                    | The project's own Vite is started in the caller's process (`createServer` with `middlewareMode`, no watcher), and its API is asked in that process through the plugin's `api.request`. No port and no manager. 0.4 s to start; a run of one story about 2 s, of all 241 about 12 s |
| `static`   | `--dir <build>`, or `--url` of a deployed build                                                                                                                                                       | Its files. Nothing runs: a write answers that it needs a dev server                                                                                                                                                                                                                |

There is no switch to force `local` next to a running dev server: both would write the same report file, and the dev server's answer is the newer one. Facts a local run keeps are in `node_modules/.cache/turbobook/reports.json` like the dev server's: each process writes the stories it ran into the file as it is then, whole or not at all.

**The catalog is OpenAPI**, made by `hono-openapi` from the routes: a route with a summary is a tool. `describeRoute({ summary })` from `turbobook/server` is all an addon writes to add one; its `.md` is then in the catalog's text, named on the text of every answer with the same parameter, callable from the command line and typed in the SDK. The writes take their bodies through `hono-openapi`'s `validator` with `zod`, so the catalog says their fields. A static build's catalog leaves out what it cannot answer (`hide: notInStaticBuild`).

**The command line** (`src/node/cli.ts`, the package's `bin`) prints the text of an address, or its JSON with `--json` or `.json`. Fields of a write are `key=value`; a value is JSON when it reads as JSON, and a field the catalog says is a list takes one value or several (`storyIds=a storyIds=b`). Text is cut at 8,000 characters at a line, saying how much was cut (`--budget`). A picture is saved to a file and its path printed. Exit 0 with an answer, 1 when the answer is an error, 2 when the command is wrong. A run with failing stories is an answer: it exits 0, and says what failed.

**The SDK** (`src/node/connect.ts`, imported as `turbobook/node`):

```ts
import { connect, parseResponse } from 'turbobook/node';

await using turbobook = await connect(); // { cwd?, url?, dir? }
turbobook.mode; // 'attached' | 'local' | 'static'
const story = await parseResponse(
  turbobook.api().story[':storyId'].$get({ param: { storyId: 'example-button--primary' } }),
);
const run = await parseResponse(
  turbobook.api().tests.run.$post({ json: { files: ['src/stories/Button.stories.tsx'] } }),
);
const text = await (await turbobook.fetch('component/example-button.md')).text();
```

Its public names: `connect`, the `Turbobook` it returns (`mode`, `url`, `root`, `fetch`, `api`, `close`), `ConnectOptions`, `Mode`, and Hono's own `parseResponse` and `DetailedError`. `api()` is the typed client the manager uses (`src/shared/client.ts`), so a program is typed from the endpoint as a panel is; `api<typeof app>()` reads an addon's.

**What is fragile.**

- A run that is waited for is one HTTP request. Node's `fetch` gives up on an answer after five minutes, so a run longer than that is asked for with `wait=false` and followed with `tests`.
- Two command lines that run stories at the same moment, without a dev server, each write the stories they ran into the report file as it is then; when both write within the same instant, the later one can leave out what the earlier one just wrote. Those stories then read as not run.
- There is no token. Vite's host check and CORS stand in front of the API, and `hono/csrf` refuses a form of another site. Vite's CORS lets a page of another port on `localhost` through, so such a page can ask for a run and read the answers, as it can read the dev server's source files.
- A Vite plugin's own warnings (an MDX file's) are printed on stderr by every command that starts the project.

`tools/cli-check.ts` checks both against the dev server and with `--static`. Local mode is not in a check: `pnpm check` runs next to this checkout's dev server, which the SDK then attaches to.

## The test widget

At the foot of the sidebar, as in Storybook (`components/sidebar/test-widget.tsx`): **Run tests** asks for a run of every story that is a test: as in Storybook, not one tagged `!test`, and not the inline story of a docs page. The bar opens what is above it: how far the run is (`Testing... 12/68`, with a ring around the stop button that fills), how it ended (`Ran 68 tests in 4.8 s`; after the server started again, what it kept of an earlier run: `From an earlier run`), the eye that switches watch mode, and a line per panel that shows a fact of a run (`Interactions`, `Accessibility`): a dot in the colour of the worst status among the stories, how many stories have an error or a warning there, and a press opens the first of them on that panel. Next to the button are two counts, the stories with an error and those with a warning: a press narrows the sidebar to them, through the filter that is there (`?status=`). The menu of a row asks for a run of one story, or of the stories below a component or a group.

**A test of a story is a run of its story page**: it renders, its play function runs, then the checks of the addons. That is the one way a story runs, so there is nothing to choose in the widget, and what it found is what every other part of the manager shows of that run: the marks in the tree, the tabs, the panels.

**Nothing runs until someone asks.** Someone is a person at the widget or at the menu of a row, a command line or an agent at the same three addresses, the static build, and watch mode for whoever switched it on: a save then runs the stories it reached, one second after the saving stops. A run someone asked for runs its stories again, whatever is kept of them, and what a story reports replaces everything that was kept of it. A story file that does not load fails each of its stories, and the run goes on; only a run with nothing to run it with (no Vitest, no Chrome) stops, and says so. Stories asked for while a run is under way join it. A run that is stopped is of what it ran. Opening a page runs its story in that tab and nowhere else, and never waits for a run: what nobody ran yet is shown as the tab finds it.

**One seam.** The widget knows an answer and three writes (`src/manager/tests.ts`): `tests.json`, and `POST tests/run.json`, `tests/stop.json` and `tests/watch.json`. It hears that a run got further the way it hears everything else: the change signal names `tests`, a few times a second while a run is under way. On the server `plugin/tests.ts` holds the run and knows nothing of what runs a story. That is a `Runner`, a function that is handed stories and hands back what each reported:

```ts
type Runner = (
  storyIds: StoryId[],
  options: { signal: AbortSignal; reported: (storyId: StoryId, facts: Fact[]) => void },
) => Promise<void>;
```

The one there is, is Vitest ([Runs outside the tab](#runs-outside-the-tab-vitest)). The run above it checks that a story's source is what it was when its run was asked for, keeps the facts in the report store, and tells the change signal.

```sh
curl -X POST -H 'content-type: application/json' -d '{}' http://localhost:6700/__turbobook/api/tests/run.json
curl http://localhost:6700/__turbobook/api/tests.json     # {"total":68,"done":31,"running":true,"watching":false}
```

**A static build** asks for its run the same way while it builds, and freezes the answers. Its pages need what the other stories report too (one tagged `!test`, a docs page's inline story): it asks for those first, and then for the tests, whose run is the one it keeps. Its widget shows that run ("Component tests of this build", `Ran 68 tests in 5.2 s`), the counts and the lines, and has no button: there is nobody to ask.

**The first paint is final.** The run and what was found are in the page (`tests.json` and `found.json`, which the root's loader asks for), and so are the two counts, which the server counts from every status, as the browser does once it has them. A duration and not "3 minutes ago": a result is of the story's current source or it is not there, so its age says nothing, and a clock would read differently on the server, in the browser and in a build of last week.

What Storybook's widget has and this one has not:

| Storybook                                                          | Here                                                                                             |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Checkboxes for what is tested (Interactions, Accessibility)        | No. A run of a story is one thing; the accessibility check is 2 to 13 ms of it                   |
| Coverage, with a link to the report                                | No. It needs a test runner that instruments the code (SB-2683)                                   |
| "Clear all statuses"                                               | No. A status is of the current source or it is not there, so there is nothing stale to clear     |
| "Ran 68 tests 3 minutes ago"                                       | "Ran 68 tests in 4.8 s"                                                                          |
| A story that waits for its run shows a spinner in the tree         | No. The widget says how far the run is                                                           |
| The run of a component shows its progress inside the row's menu    | The menu asks, the widget shows                                                                  |
| The favicon follows the run; a crash opens a dialog with the error | No. A run that could not run says why in the widget: "There is nothing to run the stories with." |

`tools/tests-check.ts` checks it against the dev server (where it saves a file of the host app for watch mode, and puts it back) and with `--static`. The run itself is in `plugin/tests.test.ts`, and what the server keeps and tells in `plugin/server-api.test.ts`.

## The toolbar

One strip, drawn once by the root route, from one list. So it is in the HTML of every page, in dev and in a static build, and nothing is added to it after the first paint.

**A tool is something in the toolbar that sets one value** (the contract's `Tool`). Without `items` it is a switch: on or off. With `items` it is a menu, and choosing an item sets the value to that item's. The toolbar draws both from the declaration alone, so such a tool has no code in the manager. A tool can also be code (`CodeTool`): a component that draws itself in the toolbar, as Storybook's own tools and its addons' are. The core's background and viewport are, because what they offer is the open story's parameters, and so is its zoom, which has a field and keys. **A tool says who reads its value**: `reader: 'story'` makes it a global, which the story's code reads (`context.globals.theme`); `reader: 'manager'` is read by the manager alone, as the canvas reads `zoom`, and is never sent to a story page, so changing it renders no story.

The list is, in this order:

| Whose         | Declared in                                                                     | Today                                                                    |
| ------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| The core's    | its manager entry, `packages/turbobook/src/manager/core.tsx`                    | zoom and viewport (the manager's), background with its grid (a global)   |
| An addon's    | `tools` in its manager entry                                                    | measure and outline (`packages/addon-measure`, `packages/addon-outline`) |
| The project's | CSF's `globalTypes` with a `toolbar`, and `initialGlobals`, in its preview file | the theme menu of `host/`                                                |

A tool of the project takes the place of the one it names.

**Backgrounds and viewports are Storybook's**, under its names and in its shapes, so a story moves over as it is. A project, a component and a story give their own options in `parameters`, and each level merges over the one before, as Storybook merges parameters. Without any, Storybook's defaults apply (`light` and `dark`; the four minimal viewports), and `disable: true` takes the tool away:

```tsx
// Swatch.stories.tsx: every story of this component
const meta = preview.meta({
  component: Swatch,
  parameters: {
    backgrounds: {
      options: {
        paper: { name: 'Paper', value: '#fdfbf7' },
        ink: { name: 'Ink', value: '#1b1c1d' },
      },
    },
    viewport: {
      options: {
        card: { name: 'Card', styles: { width: '240px', height: '320px' }, type: 'mobile' },
      },
    },
  },
});
```

Their globals name an option by its key, as in Storybook: `backgrounds: { value: 'ink', grid: true }` and `viewport: { value: 'card', isRotated: true }` (or a size of its own, `value: '600-400'`). `shared/toolbar.ts` says what a key stands for. The story page paints the background from its own parameters; the canvas sizes the frame, and the toolbar draws the two menus, from the parameters the server read from the text of the preview file, the meta and the story (`StoryEntry.parameters`), so the first HTML is right before the story ran. Options that are not literals there cannot be listed: the toolbar says so with the file and the line, as for the preview file. What the server cannot see at all, because `parameters` is a spread or a call (`...inManager(…)`), is not said: the toolbar offers the options of the levels it can read, and the story page still paints its own. On a docs page the tools offer what the first story of its component has, as Storybook's docs page has its component's. A key that the options do not have is said where the tool is, with a warning, and paints nothing. The cost: a link says `ink`, not the colour, and means something only with the options of its project.

A project's menu is CSF's own, next to the decorator that reads it:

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
  globalTypes: {
    theme: {
      description: 'The theme of the components',
      toolbar: {
        title: 'Theme',
        icon: 'paintbrush',
        items: [
          { value: 'light', title: 'Light', icon: 'sun' },
          { value: 'dark', title: 'Dark', icon: 'moon' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'light' },
});
```

An addon's tool is in its manager entry, with its icon imported. Its other half reads the global on the story page ([An addon on the story page](#an-addon-on-the-story-page)):

```tsx
// packages/addon-outline/src/manager.tsx
export default defineManagerAddon({
  tools: [{ name: 'outline', reader: 'story', title: 'Outline', icon: OutlineIcon }],
});
```

How it fits together:

- **The project's tools are read from the preview file's text**, as the index reads story files: the server renders the toolbar into the first HTML, it cannot run the preview file (it is browser code), and a page never waits for a story to run. So `globalTypes` and `initialGlobals` are written as literals. One that is not is not drawn: the toolbar shows a warning with the file and the line, and the terminal says the same. The answer is `api/tools.json`, asked again when the preview file changes.
- **The value of an item is what its reader needs**, for a tool that is data. The background and the viewport are the exception, because their shapes are Storybook's: a key of the options.
- **Who reads a built-in value.** The story page paints `backgrounds` itself (`src/preview/globals.ts`), so a frame in the canvas, a frame on a docs page and the story opened alone show the same. `viewport` and `zoom` are about the frame and not about what is in it: they are the manager's, the canvas reads them and hands them to the stylesheet, and no story page is sent them. In Storybook a story can read `globals.viewport`; here it cannot, so a resize renders no story. On a docs page they change nothing yet.
- **What a value is while the session does not hold it**: of a global, the preview file's `initialGlobals`, whichever tool sets it (the core's, an addon's or the project's own). A story page starts with the same, so the toolbar and the story agree. A value only the manager reads is undefined until it is set: zoom is then 100%, and setting it to 100% takes it out. An addon's preview entry has no `globalTypes` or `initialGlobals`: its tools are in its manager entry, and where a global starts is the project's to say. What a tool sets is held, in the session and in both URLs, only where it differs from it, as with args: choosing the default takes it out. A menu in which no item is the default (background, viewport) has "Reset" for that. A story page starts with its preview file's `initialGlobals`, under its URL's, so a story opened alone starts with them too.
- **A story that sets a global itself locks its tool**, as in Storybook: `globals: { theme: 'dark' }` on a story or its meta. The server reads those from the text (`StoryEntry.globals`), so the toolbar shows the story's value in the first HTML, and the tool is disabled, saying "Theme is set by the story". The story page composes the same globals itself, over the session's. A value only the manager reads goes the same way: a story's `globals: { viewport: { value: 'mobile1' } }` gives its frame that size. A global that is not a literal there is said where the tools are, with its line. On a docs page nothing is locked: each frame has its own story.
- **An icon** is an imported component in a manager entry, and in a preview file a name of `src/manager/components/icons.ts` (typed). A name it does not know shows the tool's title.
- **Four buttons are not tools**: "Reload story", "Open the story page in a new tab", "Copy story link" (the manager's URL, which is the whole state of the page) and, where a server can do it, "Open in editor" (the story's file). They are about the story in the canvas, so the toolbar has them where there is a canvas. They are at the right, with the layout's buttons, so a tool is in the same place on every page. Each has Storybook's key: `⌥ R`, `⌥ ⇧ I`, `⌥ ⇧ L`, `⌥ ⇧ E`.
- **Zoom is Storybook's**: the percentage, and behind it a field, zoom in and out by Storybook's steps (25% to 800%), and 50%, 100% and 200%. `⌥ =` and `⌥ -` zoom in and out and `⌥ 0` goes back to 100%; on the button itself the arrows go by 1%, with shift by 10%. 100% is held nowhere, so a link at 100% says nothing of it (`components/zoom.tsx`).
- **The address bar is not a tool either** (`components/address.tsx`): it sets no value of the session. It is there for a story that says it is at an address, by the fact `core/address`, which only [a whole app](#a-story-of-a-whole-app-tanstack-start-on-cloudflare) does, whichever renderer shows it. A story of a component has none, and its toolbar is as it was. It takes the room between the tools and the buttons, so nothing moves when it comes.
- **Measure is Storybook's** too, an addon as outline is (`packages/addon-measure`): a switch that sets Storybook's global `measureEnabled`, and a preview entry that draws, over the element under the pointer, its margin, border, padding and content in Storybook's colours, with what each band measures and the size of the content.

Not there: a key of a tool of an addon (Storybook's `M` for measure), the size fields and the rotate switch of the viewport (`isRotated` in a link does turn the frame), Storybook's `parameters.backgrounds.grid` (the size of the grid's cells), and tools in a preview file other than the project's own (`.turbobook/preview.tsx` at the root).

## Controls

`packages/turbobook/src/addons/controls` in four parts, so that what it shows is separate from how it is wired:

| File           | What                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------- |
| `rows.ts`      | Props, argTypes and args in, rows out. Runs on the server; plain data.                    |
| `controls.tsx` | One component per control type: a value in, the next value out.                           |
| `table.tsx`    | The table: sections, conditional rows, the three widths. Knows nothing of the router.     |
| `api.ts`       | The endpoint: `controls/<story id>.json` answers with the rows.                           |
| `panel.tsx`    | The wiring: the rows the endpoint answered with, and the args and globals of the session. |

`host/src/stories/EventCard.stories.tsx` has a prop for every control type and every way to arrange a row.

## The session

`packages/turbobook/src/manager/session.ts` is what the tab holds: the globals, and for every story the args that replace its own (the contract's `SessionState`).

- **It lives in the tab's memory**, so a control and the story follow a change at once.
- **The URL of the page that is open says the same**, 125 ms after the last change (`MANAGER_GAP_MS`): `?args=…&globals=…`, in the contract's encoding (JSON, plus `{"$date": …}` and `{"$undefined": true}` for what JSON cannot say). A browser lets a page write its URL only so often, and a slider changes sixty times a second.
- **The URL is read when the router arrives somewhere**: a page that was just loaded, a link, back and forward. So a link is the whole state and the server renders the page from it. A URL that says what the last one said (another panel, another tag filter) changes nothing. Which panel is open is not the session's: it is the story page's parameter, `?panel=`.
- **A link to a story carries the args that story has**, so going to another story and back keeps them. `useLinkSearch()` gives the query of such a link; the sidebar builds its links with it. A link to a story keeps the panel that is open; a link to any other page leaves `panel` out, since nothing there reads it. Globals travel to every page. Whoever makes links renders along with everything a link can say except the args of the open story: typing in a control does not render the sidebar, and its link to the open story follows with the URL.
- **A story frame reads `usePageState(storyId)`**: the globals and that story's args. Its URL is the contract's `storyPageUrl`, and the story page reads it back with `parseStoryPageUrl`. A decorator, `render` and `play` get `globals` in their context; a row or an arg with `if: { global }` follows them.

For an addon: `useArgs(storyId)` is `[args, setArgs(patch), resetArgs(names?)]`, `useGlobal(key)` is `[value, setGlobal]`, `useGlobals()` is every global as a story sees it, `useSession()` is what the session itself holds. `useStoryGlobal(storyId, key)` is a global of one story's own: state of an addon that belongs to that story and is not for sharing, such as the step its debugger stands at. The story in the canvas sees it on top of the session's globals (`usePageState(storyId, { own: true })`, which the canvas's frame asks for and nothing else does). It is in the tab's memory and in the URL of that frame, in no URL of the manager and in no link to the story, and it lasts while the story is the one that is open. `rerun()` runs the story of the canvas again, and `useOpenInEditor()` gives a function that opens a place of the project in the author's editor, or nothing where there is no server to do it. A global's value is the project's own (`initialGlobals`) while the session does not hold it, and setting it to that value, or to `undefined`, takes it out. The toolbar's tools set globals this way. The session is gone when the page is loaded again, except for what the URL holds.

## The story page

A story is a page: `<base>/preview/<story id>/?args=…&globals=…`. Its URL is its whole input, and section 3 of the contracts is its protocol. What is where:

| File                                                       | What                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/turbobook/src/preview/page.ts`                   | The page's script: reads the URL, takes the navigations its host marks, loads a story and calls its run. What is its own is its document: the run that is replaced, where an error is written, hot updates.                                                                                                                                               |
| `src/preview/run.ts`                                       | A run of a story from its first report to its last: loaders, `beforeEach`, the story shown, play, `afterEach`. Every story has it as `story.run(…)` (CSF4's `run`), the same for every renderer: the story page calls it, and so does a test.                                                                                                             |
| `src/preview/channel.ts`                                   | Everything the page says, as one `postMessage` to its host: reports, a link to another story, keys.                                                                                                                                                                                                                                                       |
| `src/preview/api.ts`                                       | What story code imports as `turbobook/preview`: `showStory`, `channel` for an addon's preview half, and what a renderer is made with (`definePreview`, `PreviewRenderer`) and its types.                                                                                                                                                                  |
| `src/preview/csf.ts`, `define.ts`                          | What a CSF4 story is made of (its preview, its meta, itself) and its lifecycle, apart from any renderer: `definePreview(renderer, input)`, which a renderer calls with itself. `csf.test.ts` holds the rules. How a story is shown is the renderer's: see [The renderer](#the-renderer).                                                                  |
| `src/preview/play.ts`, `expect.ts`, `where.ts`, `takes.ts` | What a story does once it can be shown: its play function with `canvas`, `screen`, `userEvent`, `expect`, `step`, `mount`, `waitFor` and `spyOn`, then `afterEach`, each call reported as a step. Only a story that plays loads these.                                                                                                                    |
| `src/preview/test.ts`                                      | What story code imports as `turbobook/test`: `fn()`, a spy, and the play function's tools.                                                                                                                                                                                                                                                                |
| `src/preview/fail.ts`                                      | The page's first script, inline: it reports what fails before the page's own script runs.                                                                                                                                                                                                                                                                 |
| `src/shared/navigate.ts`                                   | The way down, for any host: `showPage(window, url)` and `rerunPage(window, url)`.                                                                                                                                                                                                                                                                         |
| `plugin/story-page.ts`                                     | Serves the page and, next to it, `entry.js`, whose default export is the story. In dev that is a module of the user's Vite; a static build writes both as files, and there `entry.js` names every script the story needs and loads the story when asked. So those are fetched in one go, and once the pointer is on a link to the story (`preloadStory`). |
| `src/manager/components/canvas.tsx`                        | The canvas: the frame of the story that is open. It stays while another page is.                                                                                                                                                                                                                                                                          |
| `src/manager/components/story-frame.tsx`                   | The one frame, for the canvas and for docs.                                                                                                                                                                                                                                                                                                               |
| `src/manager/reports.ts`                                   | What the story pages of this tab reported: `useReport(def, storyId)` for a fact, `useStream(def, storyId)` for a log.                                                                                                                                                                                                                                     |

**A host can ask for the story and not for its test**: the global `shownOnly` (`SHOWN_ONLY`). The story is then shown and its run is over, with `played` as its last word: no play function, no `afterEach`, nothing they need loaded. A play function that takes `mount` is not asked, and the story is shown as any other. A docs page does this for its frames: see [Docs pages](#docs-pages).

**A frame is not tied to a story.** It is created with its first URL and lives on. Another story, other args and other globals are all a navigation of the page inside it, which that page takes without loading again. When it cannot, the browser loads a fresh page, and that works too: the page is broken or still loading, it is on another origin, the browser has no Navigation API, the story has `parameters.isolate`, the story was made with another preview file than the one before it, or the story before it has not stopped 100 ms after it was told to (a play function in a long wait). The canvas is one such frame, and it is a part of the shell (`canvas.tsx`): a frame that leaves the document starts all over, and no browser but Chrome and Firefox can move one. So it stays, out of sight, while a docs page is open, and a page that opens without a story gets one after a second, with the first story, shown and not played. It follows the address the router is on its way to, so a story does not wait for the answers its panels wait for. On a docs page the frames are a pool by their keys: the nth frame of one page is the nth of the next.

**While the next story is on its way, the one before it stays on the page**, so the canvas is never empty. A story that is a whole app takes its page away earlier: the browser keeps its picture until the HTML of the next one is there, by a view transition that moves nothing (`hold` in `page.ts`). It takes no input in that time (`inert`), and what it still asks for or throws is not taken for the next story's.

**One run of a story** reports `core/render` `loading`, then `core/prepared` (the story's real args, argTypes, parameters, tags and globals), then `rendered` and `core/height`, then `played`. Every run that does not fail ends with `played`, with or without a play function, so a host waits for one phase. A failure is `failed` with `status: 'error'` and the error, which the page also shows. A play function or an `afterEach` that fails is `failed` with `during: 'play'`: it is the story's test that failed. Without `during` the story itself failed: it did not load, it threw while rendering, or it threw something nobody caught. A story that got as far as the page stays there, with the error under it; otherwise the error is where the story would be. A run that failed is over: a play function that is still running stops at its next step. Other args or globals for the same story are shown again and are not a run: the component keeps its state and play does not run again. That also holds after a play function failed, since the story is still there. A run that left nothing on the page (it did not load, or it threw while rendering, also later) runs again with its next state.

**What a story can ask: another story.** `showStory(id)` goes to another story, with an entry in the history; the host navigates the page. Without a host (the page opened alone) the page navigates itself, and Back returns to the story before the link. **A story never asks for args or globals**: the manager owns them (its URL, Controls, the toolbar) and is their one writer. A story of a controlled component keeps its own state, as a user of the component would (`useState` seeded from the arg); a story that needs a global sets it (`globals: { theme: 'dark' }`). Storybook's `updateArgs` and `updateGlobals` have no counterpart.

<a id="a-story-that-is-running-keeps-the-focus"></a>**A story that is running keeps the focus it has.** A play function types into whatever has the focus in its page, and a browser has one focus. When the manager's document takes it, Chrome and WebKit forget which element of the framed page had it: the rest of the keys of a `userEvent.type` go to the page's body, the step still passes, and the test fails later for a reason that is not its own (7 of 8 tries with a press 20 ms into the typing). So while a run is under way and the focus is in the story's frame, a press on a button, a link or a toggle of the manager takes no focus; the click itself happens as always. It is one listener in the frame component (`story-frame.tsx`), for every button, tab, row and switch, so no part of the manager has to think of it. Every other press is left as it is, because a run can last (the debugger holds it, a play function waits): text can be selected, and someone who clicks in a field means to type there. So three things still take the focus from a running story: a menu that opens (the theme menu, the filter), which takes it itself and not by a press, a click into a field, and a press on a place that is none of those (text, an empty place). And what keeps the story's focus keeps it from the manager: after a press on a row of the sidebar while a story is held, the arrow keys go to the story. And the other way round a play function takes the focus from the manager when it clicks or tabs in the story: someone typing in the search field while a story plays can lose the rest of a word to it. (`tools/sidebar-checks.ts` did, two times in five, until it waited for the run.) `tools/interactions-check.ts` checks the press, in Chrome and WebKit.

**A story file that is deleted** is not taken away from a page that has it loaded: Vite would have the page import the file again, which can only fail, so the plugin stops that update. The index and the sidebar follow as for any change.

**The lifecycle is Storybook's own**, from `composeStory` and `prepareStory`:

| Taken                                                                                                                                                                                                                        | Left out                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Args replace each other from preview to meta to story; parameters and argTypes merge all the way down                                                                                                                        | `mount(<Other />)`: a play function shows the story, not something else                                                                    |
| Tags, with `!tag` to take one away; the last word counts                                                                                                                                                                     | `waitForElementToBeRemoved`, and the other helpers of Testing Library outside `canvas` and `waitFor`                                       |
| Globals: the project's `initialGlobals`, then the page's, then the story's own on top                                                                                                                                        | A decorator that calls `Story({ args })` with other args                                                                                   |
| `argTypes.mapping` (of a list, every item) and `if`, applied in the story page                                                                                                                                               | Story hooks outside React (`useArgs`, `useEffect` of the preview API), `updateArgs` and `updateGlobals`: a story writes no args or globals |
| Loaders: level after level, the loaders of one level together, into `loaded`                                                                                                                                                 | `story.test()`, `preview.type()`, `runStep` as an annotation                                                                               |
| `beforeEach`: in order, and what each returns runs, last first, before the next story starts                                                                                                                                 | `argsEnhancers`, `argTypesEnhancers` (the server merges argTypes with component meta)                                                      |
| Decorators: the story's own closest to the component                                                                                                                                                                         | Mocking a module                                                                                                                           |
| `addons` in `definePreview`: each is a level of annotations outside the preview file's own                                                                                                                                   |                                                                                                                                            |
| `play` with `canvas` (Testing Library, bound to the story), `screen` (the same, bound to the page: a menu, a tooltip and a dialog are drawn outside the story), `userEvent`, `expect`, `step`, `mount`, and an `abortSignal` |                                                                                                                                            |
| `mount`: a play function that takes it in its parameter runs before the story is shown, and shows it itself                                                                                                                  |                                                                                                                                            |
| `afterEach`: after the play function, the story's own first, every hook also after one that threw. Unlike Storybook's, also after a play function that failed                                                                |                                                                                                                                            |
| A story that changes ends the run before it: every tool of the play context throws from then on                                                                                                                              |                                                                                                                                            |

**In dev** `entry.js` accepts its own hot updates. An edit to the story's file or to the preview file runs the story again in place. An edit to a component under it is Fast Refresh: shown again, not a run. An edit to the file of a story that is not on screen is there when that story is shown. A file that does not load fails the run with Vite's reason, and runs again once it is fixed.

`host/src/stories/Greeting.stories.tsx` has one story for each of these. `tools/story-page.ts` checks them: the page alone (as a tool that opens a story page meets it), in the manager, and hot updates.

## The renderer

A renderer is a package, `@turbobook/<name>`, with a half for the story page and a half for Node, as an addon has. `@turbobook/react` is in `packages/react`, `@turbobook/vue` in `packages/vue`.

**A project names it once**, with the import its preview file has to have anyway: `import { definePreview } from '@turbobook/react'`. No option in `vite.config.ts` and no string names it. Node follows that import (`plugin/renderer.ts`): it parses the project's `.turbobook/preview.*` without running it, takes the module `definePreview` is imported from (under whatever name), finds that module's package with `module.findPackageJSON`, and loads `<package>/node`. Storybook loads a framework's `<framework>/preset` the same way, from a string in `main.ts`. A project has one renderer: that of its root preview file. A second preview file (the host's for the manager's own stories) has to use the same one. Without a renderer, or with an import that cannot be followed this way (an alias, a file of the project that re-exports `definePreview`), Controls has no rows before a story has run, a docs page's JSX is React's, and the plugin says so once.

**On the story page** the renderer adds how a story is shown, and nothing else. Everything else of a story is the core's and exists once (`src/preview/define.ts`, `csf.ts`, `run.ts`): the levels (addons, preview, meta, story), the decorators in their order, args, globals, loaders, hooks, play, the run. A renderer's `definePreview(input)` calls the core's `definePreview(renderer, input)` with itself, and adds the types of its framework. The renderer is two functions, named as in Storybook:

|                                                   |                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `render(args, context)`                           | What a story shows that has no `render` of its own: its component (`context.component`, the meta's) with its args.                                                                                                                                                                                                                                                                                                                     |
| `startsOver`                                      | Not set by React and Vue. Set, other args or another global of the project's run the story again from its start: see [A story of a whole app](#a-story-of-a-whole-app-tanstack-start-on-cloudflare).                                                                                                                                                                                                                                   |
| `renderToCanvas(canvas, context, story, onError)` | Puts the story on the page; it is there when this returns, or when the promise it returns resolves. `story(context)` is the story's render inside its decorators, as a function that both React and Vue take as a component. Called again with the same context when that holds other args or globals; another context takes the place of the one before. What fails while the story is shown goes to `onError`, and covers the story. |

A decorator is `(Story, context) => element`, where `Story` is a component of the renderer (`<Story />` in React, `h(Story)` in Vue) and calling it gives what it shows. So the core composes the decorators once, for every renderer.

**Vue** (`packages/vue/src/index.ts`) shows a story as an app of its own on the canvas. What its components read of the story's context is a `shallowReactive` copy whose `args` and `globals` the next call replaces, so Vue renders again what read them, as Storybook's Vue renderer does with `reactive`. A story without a `render` is `h(component, args, slots)`: an arg that is neither a declared prop nor a listener (`on…`) is a slot, as in Storybook. Vue's `errorHandler` says what kind of error it has: one in an event handler is the window's (`reportError`), where the run listens for what nobody caught; any other (setup, render, a hook) covers the story, as React's error boundary does. A decorator and a story's `render` are render functions (`h`), not templates: a template is compiled by Vue's runtime compiler, which a story page does not load. A Vue app's plugins (a router, a store: `app.use`) have no place yet; Storybook has `setup(fn)`.

**In Node** the renderer has one job (`Renderer` of `turbobook/vite`): `component(file, exportName, root)`, a component's props and description, read from its source without running it. Controls rows and the props of a docs page come from it before any story has run. React's wraps Storybook's own React component meta extractor (`packages/react/node.ts`). Vue's uses `vue-component-meta`, the Vue language tools' own reader, which Storybook's Vue renderer uses too (`packages/vue/node.ts`): props, and events as the listener props a story writes (`click` is `onClick`), from one checker per project that is made from the project's folder and not from its tsconfig (a create-vue tsconfig has `files: []` and references, which the checker does not follow), and that is handed what changed on disk before it is asked. A component's description is the doc comment on its default export, which in a single-file component is a plain `<script>` block next to `<script setup>`. What a renderer cannot read is a component without props, and the server says why. The core asks again after any change to a file but a stylesheet: a component's props follow imports that Vite's graph does not have.

**The author's JSX in a docs page** is the renderer's JSX: MDX compiles it against the renderer's package (`jsxImportSource`), so in a React project it is `@turbobook/react/jsx-runtime`, which is React's, and in a Vue project `@turbobook/vue/jsx-runtime`: Vue's `h`, with what is written inside a component as its default slot. `style={{ gap: '12px' }}` is Vue's style there: a number gets no unit. The docs components a project's manager file exports are React in any project, because the manager is.

**Which React.** `@turbobook/react` imports `react` as a peer, so a project's story pages render with the project's React, while the manager renders with its own. In this workspace a renderer package is a link, and would find the React of its own folder: `resolve.dedupe: ['react', 'react-dom']` in the project's `vite.config.ts` makes it the project's (`['vue']` in a Vue app). `examples/react-18` proves it: the host's example and fixture stories, shown with React 18, next to a story whose play function fails on any other React; the manager and its panels are on React 19 there.

**The examples.** `examples/vue` has the host's example and fixture components as Vue single-file components, with stories of the same titles and names, so every check runs against it. `examples/react-18` lists the host's story files themselves. A check runs against either with `PROJECT` (`tools/project.ts`): `PROJECT=examples/vue PORT=6710 pnpm check`. In a project that installed the packages, Vite bundles the renderer like any dependency, and the core not (`optimizeDeps.exclude`): the renderer imports the page's own copy of the run. Vite's optimizer takes no `.jsx`, so a renderer is written without JSX.

## A story of a whole app: TanStack Start on Cloudflare

`packages/tanstack-cloudflare` is `@turbobook/tanstack-cloudflare`, a renderer whose stories are pages of the app itself. [`vitest-plugin-tanstack-cloudflare`](https://github.com/kasperpeulen/vitest-plugin-tanstack-cloudflare) does the work: it runs the app's Cloudflare Worker, its D1 database and its browser code in one tab. The renderer is a few lines around its `renderServer()`, after the Storybook framework for Next.js in `storybookjs/e2e-stories`. So links, loaders, server functions, cookies and SQL are the app's own, and nothing of the router or of a server function is mocked.

```ts
// .turbobook/preview.ts
import { definePreview } from '@turbobook/tanstack-cloudflare';
export default definePreview();

// stories/notes.stories.ts
import { env } from 'cloudflare:workers';

import preview from '../.turbobook/preview.ts';

const meta = preview.meta({ title: 'Notes' });

export const OneNote = meta.story({
  args: { url: '/notes/1' },
  beforeEach: async () => {
    await env.DB.prepare("insert into notes (title) values ('Groceries')").run();
  },
});
```

- **A story is a page**: its args are the `url` and the `headers` it is opened with, so Controls has the url, and another url opens another page. A `render` makes them from other args and from the globals, and may be asynchronous.
- **Who is logged in, and what is in the database, are menus of the toolbar**: `globalTypes` of the preview file, read by its `beforeEach` and its `render`, and so there for every page. A page that is not for someone does what the app does: it redirects, or says so. A page the app answers with a 5xx fails the story.

```ts
export default definePreview({
  globalTypes: { viewer: { toolbar: { title: 'Viewer', items: ['nobody', 'ada'] } } },
  initialGlobals: { viewer: 'nobody' },
  render: async ({ url }, { globals }) => ({
    url,
    headers: globals.viewer === 'nobody' ? {} : { cookie: await cookieOf(globals.viewer) },
  }),
});
```

- **Another arg, or another global of the project's, is another run** (`startsOver` of the renderer): the hooks fill the database again, and the page is opened again. A global of a tool, a background or the step debugger, leaves the page as it is.
- **Stories of one component** can stand next to these, made with a second preview file whose `definePreview` is that of `@turbobook/react`. What they import is compiled as the Worker's code, as everything in a story file is: that is right for a button, and not for a component that calls a server function or navigates. That one is shown on its page. The stylesheets are those the preview file or the story file imports: one that a component of the app imports itself is not there.
- **A story starts as a new visitor with an empty database**, and its `beforeEach` fills it: `env` there is the Worker's own. When the story goes, its page is left and the databases are as they were. In between, the app is the app: a click on a link opens the next page, a form writes to the database.
- **The toolbar has an address bar**: it says where the app is, follows every link, redirect and Back, and goes where you type, with Enter: `/growers`, `growers`, or a URL pasted whole, of which the host is left out. That is a navigation of the app, as a click on a link is: its database and who is logged in stay. "Reload story" goes back to where the story starts, and the `url` in Controls is what it starts with. So a link to the story opens it at its start, and not at the address in the bar.
- **A play function's `canvas` is the page's `<body>`**, and it can read the database: `env.DB.prepare(…)`.
- **The Vite config is one of its own**, `turbobook.config.ts` next to the app's `vite.config.ts`, as the plugin wants it for tests: `tanstackCloudflare()` takes the place of `cloudflare()` and `tanstackStart()`, which run the Worker in workerd. `vite --config turbobook.config.ts` serves the stories, and `vitest run --config turbobook.config.ts stories` runs them: without the name of their folder Vitest takes the app's own test files too.

```ts
// turbobook.config.ts
import { storyPages } from '@turbobook/tanstack-cloudflare/vite';
import react from '@vitejs/plugin-react';
import { turbobook } from 'turbobook/vite';
import { defineConfig } from 'vite';
import { tanstackCloudflare } from 'vitest-plugin-tanstack-cloudflare';

export default defineConfig({
  plugins: [
    storyPages(tanstackCloudflare, { d1: { DB: { migrations: 'drizzle' } } }),
    react(),
    turbobook({ stories: ['stories/**/*.docs.tsx', 'stories/**/*.stories.ts'] }),
  ],
});
```

**What `storyPages()` is for** (`vite.ts`). It gives the project's own `tanstackCloudflare` its options, and the name of the Vite environment the story pages are built in. It has the plugin's `standalone` run before the page's own script: what the plugin's setup file is for a Vitest test. And it loads a page again when a file of the Worker is saved.

**What the core does for it.** `renderToCanvas` may return a promise, and the run waits for it. A story whose `canvasElement` is no longer the element it was given is a whole app, and that is all a renderer has to do for the rest: the run says where the app is (`core/address`), when it is shown and after each `navigatesuccess` of the page's `navigation`, and says that it is as tall as a window (`APP_HEIGHT`, 600 px). The manager opens another address with `location.assign` on the frame, a navigation without the host's mark, which is the app's to follow. The address of a story page is the app's while an app is on it: a navigation to a story page is never the app's to follow, and a page that loads again puts its own address back first (`page.ts`).

**A save** of a story runs it again in place. A save of a file the Worker is made of loads the page again: a document runs the app once, and replaced in place there would be two of it.

**The url is typed in Controls** key by key, and every url is another page. So a story that starts over waits for a quarter of a second without another arg (`TYPING_MS` in `page.ts`).

**A static build** is `vite build --config turbobook.config.ts --mode turbobook`, like that of any project: the Worker, its migrations and SQLite are in it, and every story runs once while it is made. [What the plugin says of a host](https://github.com/kasperpeulen/vitest-plugin-tanstack-cloudflare#without-vitest-and-as-a-static-build) holds here too:

- **Everyone who can open it can read the Worker's code and the `vars`.** Give it made-up values, and put it behind a login when the code is not public.
- **It has a domain of its own**, `storybook.example.com` and not a folder of a site: a story page takes the address of the app's page.
- **It is for Chrome, Edge and Safari from 26.2**, also on an iPhone: the app needs the Navigation API. An older browser says so in the place of the story. Firefox has it from 147, and was not tried.

**A docs page** has these stories next to each other, each with a database of its own and in a window of 600 px that it scrolls in, so what the app gives the height of its window, or puts at its bottom, is where it belongs. And JSX of the author's own is React's, as in a React project. So is a story that renders JSX, a diagram on a `*.docs.tsx` page: `stories/adding-a-note.docs.tsx` of the example has both.

**Not there:**

- **Two story pages at once on a dev server** (a docs page with two of these stories, two tabs) share a cookie by which the plugin knows which tab a photo or a video is for, so a file that comes from the Worker can be missing in one of them. A static build has a Service Worker for that.
- **A refresh of a story that is open in a tab of its own.** The tab is at an address of the app by then, which is no file and no page of the dev server. In the manager a refresh is the manager's.
- **More than some 20 other stories in 10 seconds in Safari**, which allows a tab 100 changes of its address in that time. Past that it refuses for a few seconds, and a story can fail.
- What the plugin itself [does not do](https://github.com/kasperpeulen/vitest-plugin-tanstack-cloudflare#limits), such as Queues, KV and Images.

`examples/tanstack-cloudflare` is a small app with these stories. CI runs them, and then `tools/app-check.ts`, which checks the same stories on their own story pages: those of the dev server, and those of a static build, in Chrome and in WebKit.

## A play function is a test

Everything a play function tests with arrives in its context, and belongs to that one run: `canvas`, `screen`, `userEvent`, `expect`, `step`, `mount`, `waitFor`, `spyOn`. `turbobook/test` exports `fn()`, because a spy is made where the args are written, and the same tools for a play function written for Storybook, which imports them: `expect`, `userEvent`, `within`, `screen`, `waitFor`, `spyOn`. While a play function and its `afterEach` hooks run, each of those exports is that run's tool (the module's binding changes, `lend` in `test.ts`), so it reports the same steps, and `within(canvasElement)` is `canvas`. At any other time it throws, and says why. `WaitsAndSpies` of `Subscribe.stories.tsx` is written that way.

```tsx
// Subscribe.stories.tsx
const meta = preview.meta({
  component: Subscribe,
  args: { onSubscribe: fn() },
  // After every story of this form, whatever its play function did.
  afterEach: ({ canvas, expect }) => {
    expect(
      canvas.queryAllByRole('alert').length + canvas.queryAllByRole('status').length,
    ).toBeLessThanOrEqual(1);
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

**The libraries.** `expect` is Vitest's (`@vitest/expect`: Jest's matchers on Chai) with Testing Library's matchers for the DOM (`@testing-library/jest-dom`). `fn()` is Vitest's spy (`@vitest/spy`), which also reports each call to the Actions panel. `canvas`, `screen`, `userEvent` and `waitFor` are Testing Library's, `spyOn` is Vitest's. Ours is the glue `@vitest/expect` asks for, and the stand-ins below.

**Steps.** Nothing is patched to learn what a play function did. The page hands out the tools, and what it hands out stands in front of the library: a call goes through it, and is reported as a step of the run. That is the stream `core/steps` (`StepEntry` in the contracts). A step has two entries with the same `id`, one when it starts and one when it ends. From `FailsAnAssertion`:

```json
{ "id": 3, "parent": 1, "name": "userEvent.type", "args": [{ "$element": "input" }, "ada at example"], "status": "running" }
{ "id": 3, "ms": 82, "status": "passed" }
{ "id": 7, "name": "expect.toHaveTextContent", "args": ["Thanks!"], "subject": { "$element": "p" }, "status": "running" }
{ "id": 7, "ms": 0, "status": "failed", "error": { "message": "expect(element).toHaveTextContent()\n\nExpected element to have text content:\n  Thanks!\nReceived:\n  Enter an email address.", "stack": "…", "at": { "file": "/src/stories/Subscribe.stories.tsx", "line": 46, "column": 39 } } }
```

So a list is `steps[id] = { ...steps[id], ...entry }`, which is `foldSteps` of the contracts. `name` is what was called (`canvas.findByRole`, `expect.not.toBeInTheDocument`, `mount`, `waitFor`, `spyOn`). Two names are groups: `step`, which the author named with its first argument, and `afterEach`, the hooks after the play function. `parent` is the group a step happened in. Arguments are in the contracts' encoding, where an element is `{ $element: 'button#save.primary' }` and a function `{ $fn }`. A step that the debugger can hold before says `waits: true`. A stream is kept in the tab; the server keeps none.

**The summary.** When the test is over, the run says it once more as a fact, `core/test`: `{ status: 'success' | 'error', count, steps }`, with the steps as the list above. A fact is what a run through Vitest keeps, so a panel has the steps of a run it was not there for in its first HTML, and a story whose test passed has a status: `success`. The test is the play function and the `afterEach` hooks that take a tool. A story without a test reports no steps and no summary, and `Prepared.tested` says which of the two a story is. A play function that uses no tool (plain DOM and `throw`) is a test with no steps: when it throws, the summary says `error`, and what it threw is in `core/render`. A run that fails with its test under way (the story throws on a click) says the summary then, with the steps so far.

**`waitFor` and `spyOn`.** `waitFor(() => expect(spy).toHaveBeenCalled())` is one step. What its callback does is tried again and again, and none of that is a step. (A callback that is itself still waiting when the `waitFor` gives up goes on by itself, and what it does from then on is a step again.) When its time is up it fails with what the callback last threw, at the place of the `waitFor`; Testing Library's own message would add the whole page. `spyOn(object, 'method')` is a step too, and the spy is its run's: when the next story comes, or the run has failed, the method is the object's own again.

**A failure** is a failed run: `core/render` `failed`, `status: 'error'`, `during: 'play'`, with the same error as the step that failed. The message is the library's, without the colour codes Chrome is given, and with the two values as a diff where an assertion compared two (Vitest's own `processError`). `at` is the place in the author's file: the call that threw, found from the stack and taken back to the source through the script's source map (Vite's own in dev, and a `.map` next to each script of a static build, which holds no source text and which no page loads until a play function fails). The page shows the story with the error under it, the manager's canvas says "Story failed" as for any failed run, and a run through Vitest keeps the fact, so the story's status is `error`.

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

| A story                          | Before                  | Now                  |                                                                                                                   |
| -------------------------------- | ----------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| without a spy or a play function | 52.7 KB gzip, 7 scripts | 53.3 KB, 7 scripts   | None of the test API. The 0.6 KB is the run itself: `mount` and how it is found, `afterEach`, the element marker. |
| with `fn()` and no play function | 53.3 KB, 9 scripts      | 56.3 KB, 10 scripts  | Vitest's spy in place of our own ten lines                                                                        |
| that plays                       | 104.0 KB, 9 scripts     | 166.3 KB, 10 scripts | The assertions: Chai, `@vitest/expect`, the DOM matchers, and the reader of source maps                           |

A story that plays is not shown later for it: the 62 KB arrive after the story is on the page. A project that declares an `afterEach` that takes a tool in its preview file makes every story a story with a test. (These are the numbers of the piece that built this. With the accessibility addon in the project a story page also loads axe: see [Accessibility](#accessibility).) The source maps add 0.9 MB of files to this build's 12 MB; a page asks for one when a play function fails. In dev the plugin has Vite prepare the test libraries when it starts, so the first story that plays does not make Vite load the page again.

What is not there: `expect.soft` and `expect.poll`, mounting something other than the story, `spyOn` outside a play function (in a `beforeEach`), and the steps of the try that ended a `waitFor`.

`host/src/stories/Subscribe.stories.tsx` has a story for each of these, four of them failing on purpose. `tools/story-page.ts --only play` checks them, in dev and with `--static`.

## An addon on the story page

An addon's preview entry is annotations, like those of a preview file: decorators, `beforeEach`, `afterEach`, loaders, parameters. It is a function that returns `definePreviewAddon(…)`, which names the types it brings; a preview file imports it and lists it, called:

```ts
// packages/addon-a11y/src/preview.ts
import { definePreviewAddon } from 'turbobook/preview';
export default () => definePreviewAddon<{ parameters: { a11y?: A11yParameters } }>({ afterEach });
```

```tsx
// the project's .turbobook/preview.tsx
import a11y from '@turbobook/addon-a11y/preview';
import outline from '@turbobook/addon-outline/preview';

export default definePreview({
  addons: [outline(), a11y()],
  parameters: { layout: 'padded', a11y: { test: 'todo' } },
});
```

- **What it adds to the types is checked from there on**: with `a11y()` listed, `parameters.a11y` is checked in that file, in every `preview.meta()` and in every `meta.story()` made with it. The core's own parameters (`layout`, `isolate`) are checked always; any other key is the project's own. The name and the shape are Storybook's CSF4 (`definePreviewAddon`, `addons: [addonA11y()]`).
- **Each addon is a level of annotations outside the preview file's own**, in the order they are listed. So its decorators go around the project's, its `beforeEach` runs before the project's and its `afterEach` after, its parameters are what the project's, a meta's and a story's go over. A theme is a decorator, a mock is a `beforeEach` that returns its undoing, a check is an `afterEach`.
- **It is for the stories made with that preview file.** A project can have more than one (this repository has two: the app's, and the manager's own parts'); each lists what its stories need.
- **Nothing is injected.** A story carries all it needs through the imports of its own file, so it is the same story in a test runner or another tool. The price is that an addon is listed twice: in `vite.config.ts` and in the preview file. The import in the preview file is the preview entry's one declaration: the Node half does not name it, so nothing compares the two lists. **A panel says it where it is empty**: the Accessibility panel, for a story whose run ended without its check, says the preview file does not list `a11y()`; the File panel says so in its Elements row.
- **It needs no renderer unless it renders.** `definePreviewAddon` of `turbobook/preview` has no renderer in it; a preview entry with a decorator or a `render` uses the one of its renderer (`@turbobook/react`), which types the decorator for that framework. The outline addon marks the page with a hook and `channel.onState`, so it works with any renderer.
- **It costs a story page what it imports**, and an addon that is not listed costs nothing. A preview entry that needs something large asks for it when it uses it, with an `import()` of its own, as the accessibility check does.
- **What it says is a report**: `channel.report(definition, value)` from `turbobook/preview`, with a definition (`defineReport`) that the addon's halves share. A fact is kept from a run through Vitest like the core's own: an endpoint of the addon reads it as `(await c.var.turbobook.story(id)).reports['a11y/result']`, and its `status` counts towards the story's.
- **What it is told is state.** A decorator and a hook get `globals` and `parameters` in their context. Code that is neither listens to `channel.onState`. Nothing sends it a message.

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

**The report** is the fact `a11y/result` (`@turbobook/addon-a11y/report`): three lists of rules, `violations`, `incomplete` (what a rule could not decide, such as text on a gradient) and `passes`. A rule has axe's `id`, `help`, `description`, `helpUrl`, `impact` and `tags`, how many elements it has there (`total`) and the first 50 of them (`nodes`). An element is its selector, and where something is wrong also the element as written (cut at 300 characters) and what is wrong. `count` is the number of rules that failed; `status` is `success`, or `warning` or `error` as `test` says. A finding does not fail the run. From `Fixture/Notice`, Hard To Read:

```json
{
  "status": "warning",
  "count": 1,
  "violations": [
    {
      "id": "color-contrast",
      "impact": "serious",
      "help": "Elements must meet minimum color contrast ratio thresholds",
      "helpUrl": "https://dequeuniversity.com/rules/axe/4.14/color-contrast?application=axeAPI",
      "total": 1,
      "nodes": [
        {
          "target": ["p"],
          "html": "<p style=\"…\">After that, your projects can be read and not changed, …</p>",
          "summary": "Fix any of the following:\n  Element has insufficient color contrast of 1.91 (foreground color: #b8bcc0, background color: #ffffff, …). Expected contrast ratio of 4.5:1"
        }
      ]
    }
  ],
  "incomplete": [],
  "passes": [
    {
      "id": "button-name",
      "help": "Buttons must have discernible text",
      "total": 1,
      "nodes": [{ "target": ["button"] }]
    },
    "… 12 more rules …"
  ]
}
```

A run through Vitest hears the same as a tab and the server keeps it, and the story's status counts it: the sidebar marks a story with a finding. A panel's endpoint reads the fact from `c.var.turbobook.story(id)`.

**Highlighting is state**, as the step debugger is: the story global `a11yHighlight: { list, rule }` draws a line around the elements that rule has in that list, in what the page's own last check found. Without `rule` it is every rule of the list. The panel sets it for one story; a URL does the same:

```
<base>/preview/fixture-notice--hard-to-read/?globals={"a11yHighlight":{"list":"violations","rule":"color-contrast"}}
```

The line is a rule in a style sheet of the page's own (`adoptedStyleSheets`), by the element's selector. So nothing of the story is touched, and an element that is rendered again keeps its line. The line is of the last check: after other args, which are not checked again, it can be around something that is no finding any more.

**When it runs.** After the browser has made a frame of the story, after its test, and before the run's last word, `played` or `failed`: a host that waits for the end of a run has the result. It waits for that frame 100 ms at most: a story frame below the fold, or in a tab nobody looks at, gets no frame for seconds. A test that failed leaves a story to check; a story that never came up does not. Other args or globals are not a run, so they are not checked again: running the story again is. A story that is replaced while its check is under way does not wait for it, and what that check finds is dropped.

**What it costs**, on the static build of this repository, against `main` without the addon. `pnpm node tools/run-cost.ts <dir>` measures it: the median of 9 loads in a browser with nothing cached. Every number below is in `tools/results/run-cost-before.json` or `run-cost-after.json`.

| A story page                                | JavaScript, gzip | First paint | Story on the page | Run over |
| ------------------------------------------- | ---------------- | ----------- | ----------------- | -------- |
| Button, before                              | 55.0 KB          | 40 ms       | 27 ms             | 28 ms    |
| Button, now                                 | 238.8 KB         | 44 ms       | 27 ms             | 99 ms    |
| Page, before                                | 53.5 KB          | 44 ms       | 27 ms             | 27 ms    |
| Page, now                                   | 236.8 KB         | 40 ms       | 29 ms             | 109 ms   |
| Subscribe (plays), before                   | 162.4 KB         | 44 ms       | 26 ms             | 283 ms   |
| Subscribe (plays), now                      | 346.7 KB         | 36 ms       | 25 ms             | 368 ms   |
| a story that plays, with `test: 'off'`, now | 163.3 KB         | 32 ms       | 23 ms             | 53 ms    |

- **axe is 184 KB of JavaScript over the wire (660 KB to parse), for every story page of a project that lists the addon.** It is one chunk with one address, so a browser fetches it once. The page asks for it once the story is on the page, so a story is there and painted when it was before. A paint lands on a frame, so it is 32 to 44 ms, before and now.
- **A run is over 70 to 85 ms later** in a fresh page: a frame, then fetching and compiling axe. That is what a host waits longer for.
- **The check itself is short on small stories and long on large pages**, and it runs on the page's own thread, which a story frame shares with the manager. In a page that has axe already: 2 to 13 ms over the stories here, 4 ms in the middle. Next to a table of 500 rows (3,000 elements): 0.2 s. Of 2,000 rows (12,000 elements): 0.8 s. For that long the story and the manager do nothing, once per run of that story.
- **The server's own browser** (which Vitest has since replaced), over the 59 stories that `main` has too: 3.5 s before and 3.8 s now, eight at a time as a build runs them. One at a time 6.4 s and 8.2 s, about 32 ms a story, because every story is a fresh page there and compiles axe again.
- **The fact is small**: 1.8 KB of JSON in the middle, 3.1 KB on average, 10.5 KB at most here, and 5.5 KB next to the table of 2,000 rows, because a rule lists 50 of its elements and counts the rest. The server keeps it; no page reads it until a panel's endpoint serves it. The summary of a test, `core/test`, is 0.7 KB in the middle and 16 KB for a play function of 150 steps.
- **A project without the addon pays nothing**: no file of it is in a story page.

To know:

- The body is checked, not the document: a rule about a whole page (its title, its one `main`, its first heading) is not asked of a story, and `region` is switched off for the same reason. What a story puts outside its root, a dialog in a portal, is checked.
- An element in a shadow tree or in a frame is in the report, with a selector per tree, and cannot be highlighted: a style sheet of the page does not reach into the next tree.
- A rule lists the first 50 of its elements. The highlight draws those.
- The line is drawn with `outline`, so an element that is see-through has a see-through line, and an ancestor that clips its content clips the line.
- The same engine gives the same result in a tab and in a run through Vitest. Another engine finds the same rules and can write an element differently.

Not there: a tool that switches the check off for a session, simulating how colours are seen, and checking again without running the story again.

`host/src/stories/Notice.stories.tsx` has a story for each of these. `tools/a11y-check.ts` checks them, in dev and on a build, in Chrome and WebKit.

## The Accessibility panel

The manager's half of `packages/addon-a11y`: what the check found in a story, and a way to see it in the story.

| File              | What                                                                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `addon.ts`        | The Node half: the name, the address of the manager entry, and the endpoints, imported.                                                 |
| `src/manager.tsx` | The manager entry: the panel, and the fact its tab shows (`a11y/result`).                                                               |
| `src/api.ts`      | The endpoint: `a11y/<story id>.json` answers with what the check found in the last run the server kept. It passes the fact on as it is. |
| `src/panel.tsx`   | The panel.                                                                                                                              |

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
- A story whose run went to its end without a check says so too, and that the check is the addon's preview entry, which the preview file imports and lists: so a preview file that leaves `a11y()` out is said where the findings would be. A run that failed before the check is not taken for that.
- A check that itself failed (axe did not load, or was given something it cannot read) shows its message in place of the lists.
- Which list is open, and which rules, is kept while the panel is on screen, also from story to story. It is not in the URL.
- The panel is linked with the manager like every panel, so every story URL carries its code: 5.5 KB of JavaScript and 1.2 KB of CSS, gzip, together with the sidebar's part and the core's tabs (see the pull request of SB-2677). The findings of a story are in a page only when this panel is the one that is open.

**One element.** Every element of an open rule has "Jump to element", as in Storybook: the highlight is then that element alone (`{ list, rule, element }`, its place in the rule's `nodes`), and the story page scrolls it into view. An element inside a shadow tree or a frame gets no line, so it has no jump. "Copy link" copies this page's URL with `?a11y=violations.color-contrast.1` (a list, a rule, and the element counted from 1, as Storybook's links count). That parameter has one reader, this panel: the server renders the page with that list and that rule open, and once the page has come to life the panel chooses the element in the story and takes the parameter out of the URL (`useLinkParameter`), so a link to another page does not carry it on.

Not there: expanding or collapsing every rule at once, and Storybook's layout of an open rule (its elements as a list on the left, the one that is chosen on the right): here they are under each other, each with its buttons.

`tools/a11y-panel-check.ts` checks it against `host/src/stories/Notice.stories.tsx` and `EventCard.stories.tsx`, in dev and with `--static`, in Chrome and with `--browser webkit`.

## The Interactions panel

`packages/turbobook/src/addons/interactions`: the steps of a story's test, as they happen, and a debugger to walk through them. It is the first panel written on the addon shape from nothing, and the first that reads a stream.

| File                      | What                                                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `addon.ts`, `manager.tsx` | The Node half (the name, the manager entry and the endpoints), and the manager entry: the panel, and the fact its tab shows (`core/test`). |
| `api.ts`                  | The endpoint: `interactions/<story id>.json` answers with the steps of the last run the server kept, and what that run failed with.        |
| `steps.ts`                | The rules, as plain data: which rows the list has, and what each button of the debugger asks for. `steps.test.ts` holds them.              |
| `value.tsx`               | How a step reads: `userEvent.click(<button#save.primary>)`, `expect(<p>).not.toHaveTextContent("Thanks!")`.                                |
| `panel.tsx`               | The wiring and the panel itself.                                                                                                           |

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

| On a story URL                                  | Before                   | Now                                                  |
| ----------------------------------------------- | ------------------------ | ---------------------------------------------------- |
| The manager's JavaScript                        | 230.6 KB gzip, 4 scripts | 234.2 KB, 4 scripts                                  |
| The manager's stylesheet                        | 13.4 KB                  | 14.2 KB                                              |
| The page of a story without a test, on Controls | 12.56 KB                 | 12.61 KB: the tab's fact rides in the story's answer |
| The page of `Subscribes`, on Interactions       |                          | 12.3 KB, with its 16 steps                           |

So the panel is 3.7 KB of JavaScript, the same on every URL. A story that does not play pays that and nothing else: no request, and no step in its HTML. The steps of a story are in a page only when the Interactions panel is the one that is open.

Not there: collapsing a group, a button that scrolls to the end or to the error, the note that a story changed while it was debugged, and `PAUSED` in the tab (a tab shows a fact, and a hold is not one).

`tools/interactions-check.ts` checks all of this against the stories of `host/src/stories/Subscribe.stories.tsx`, in dev and with `--static`, in Chrome and with `--browser webkit`.

## Docs pages

A docs page is an MDX file, as in Storybook, or [a story file with the page in its doc comment](#a-page-in-typescript-docstsx). In MDX it is prose, docs blocks under the names Storybook gives them, and JSX of the author's own with its own imports.

```mdx
import { Canvas, Controls, Meta } from 'turbobook/blocks';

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

| In the file                                                                    | Where it is shown                                                                                           |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Markdown, and HTML that is written out (`<br />`, `<kbd>`, `<details>`)        | The manager, as the HTML it stands for                                                                      |
| An element imported from `turbobook/blocks`                                    | The manager, as its name and its props, which are data                                                      |
| An element imported from the project's manager file (`.turbobook/manager.tsx`) | The manager: a docs component of its own graph, drawn with its props (data) and what it holds (parts again) |
| Any other JSX or expression                                                    | A story page, in a frame: it is the author's app code                                                       |
| `import` and `export` lines                                                    | Module code, for the author's JSX. The imports of the blocks and of the manager file are taken out.         |

So where an element is drawn is read off its import, in the MDX file itself. Nothing of the MDX file runs in the manager: what runs there is what the manager links, the core and the docs components the project's manager file exports. The author's JSX runs where a story runs: with the app's React, the app's styles and the preview file's decorators. Both halves assume React: the MDX compiler writes the author's pieces for React's JSX runtime, and a docs component is a React component, because the manager is React.

- **Both halves come from one run of MDX's own compiler** (`@mdx-js/mdx`), with one plugin in it. The plugin reads the parts for the manager off the compiler's tree (`DocsPart` in the contracts) and leaves the module code and one component per piece of JSX, which the compiler then writes as a module. 12 ms for a page. A file is compiled twice, by two readers that each keep one half: the index keeps the parts, Vite's transform the module.
- **A piece of the author's JSX is a story**, an inline story: `<docs id>-inline-<n>`, with the tag `inline`, which keeps it out of the sidebar. The MDX file is its story file: the plugin adds the project's preview file and `export const Inline<n> = meta.story({ render })` to what the compiler wrote. So it has a story page, an entry module and a height like any story, a run through Vitest runs it, and a static build bundles it, all without a line that knows about docs.
- **Neighbouring pieces are one story**, so one frame: three components and a `<style>` under each other share a document.
- **HTML that is written out is prose.** MDX has no HTML, only JSX, so `<br />`, `<kbd>` or a `<details>` with Markdown in it are written as JSX and are no code of the author's. An element with a lowercase name and attributes that are written out is prose when Markdown could have said it: when the sanitiser, which all prose goes through, leaves it as it is. A `style`, a class, a `<script>`, a prop that is an expression or a component inside make it the author's own, for a frame.
- **A block's props are data.** A literal is itself. Something the file imports is a reference: `of={HeaderStories.LoggedOut}` is that story, `of={HeaderStories}` those stories' component, `of={Header}` the file and the export. Nothing is run to find out.
- **A part can hold parts.** A docs component holds what is written inside it, made by the same rule: Markdown, blocks, other docs components, and the app's JSX as a frame of its own. Neighbouring pieces of app JSX are one frame within one list, never across a component.
- **A page says what it is with `<Meta>`.** `<Meta of={HeaderStories} />`: the docs page of that component, under it in the sidebar, where the page that the tag `autodocs` generates would be. `<Meta title="Guides/Start" />`: a page of its own. Neither: a page named after its file.

**The blocks** are Docs' own (`packages/turbobook/src/addons/docs`). `blocks.ts` lists them with their props, for the author's editor; that module is never run. A block has two halves: `api.ts` makes of its name and props what it shows, on the server, inside the one answer of the page (`docs/<docs id>.json`), and `docs.tsx` draws that.

| Block                              | Shows                                                                                                                                                                                                          |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Meta`                             | Nothing: it says what the page is                                                                                                                                                                              |
| `Title`, `Subtitle`, `Description` | The page's name (or the text it holds); the text a `Subtitle` holds, or the meta's `parameters.docs.subtitle`; the component's doc comment (or a story's, or another component's, with `of`), read as Markdown |
| `Markdown`                         | Markdown it holds as a string, or a file the page imports as text (`import readme from './README.md?raw'`, then `<Markdown>{readme}</Markdown>`)                                                               |
| `Primary`, `Canvas`, `Story`       | A story in a frame: the first of the component with its toolbar, one that `of` names with its code (and its toolbar with `withToolbar`), or one with nothing around it                                         |
| `Source`                           | A story's code, or any code (`language`, `tsx` when it says none)                                                                                                                                              |
| `Controls`                         | The controls of a story, which change that story wherever the page shows it. They are the Controls panel's own (`addons/controls/story.tsx`).                                                                  |
| `ArgTypes`                         | A component's props, as a table                                                                                                                                                                                |
| `Stories`                          | Every story of the component, each under its name and its doc comment                                                                                                                                          |

All twelve of Storybook's core blocks are there. Not there: `Unstyled`, `useOf` and the blocks for design tokens (`ColorPalette`, `IconGallery`, `Typeset`), which wrap the author's own components; those are what a docs component of the project's own is for.

**The page a component gets without anyone writing one** (`autodocs`) is the same list of parts, written down once in `api.ts`: `Title`, `Subtitle`, `Description`, `Primary`, `Controls`, `Stories`. There is one way a docs page is made.

### A page in TypeScript: `*.docs.tsx`

A docs page can also be a story file. A file called `*.docs.ts` or `*.docs.tsx` holds CSF stories like any other's, and **the doc comment right above its meta is the page**, in Markdown. It is for a page whose stories are its own: a change that is explained, a chapter of an architecture, with diagrams that are plain TSX.

```tsx
// src/changes/optimistic-comments.docs.tsx
import preview from '../../.turbobook/preview';
import { CommentThread } from '../comments/CommentThread';
import * as ThreadStories from '../comments/CommentThread.stories';

/**
 * # Comments post instantly
 *
 * A comment shows up the moment you press Enter.
 *
 * @canvas {@link Sending}
 *
 * @story {@link Flow}
 *
 * Nothing changed for a thread you can only read: {@link ThreadStories.ReadOnly}.
 */
const meta = preview.meta({ title: 'Changes/Comments post instantly', component: CommentThread });

export const Sending = meta.story({
  args: { comments: [{ author: 'Ada', text: 'Ship it', state: 'sending' }] },
});
export const Flow = meta.story({ render: () => <p>draft → sending → sent</p> });
```

- **Three blocks**: `@canvas`, `@story` and `@controls`, each with one story, on a line of its own, not in a list or a quote. They are the `Canvas`, `Story` and `Controls` of MDX. Any other tag with a link, `@see {@link Sending}`, is said to be no block: a page says that in a sentence. A page that needs another block, a prop of one, or a docs component of the project is an MDX file.
- **`{@link Name}` in a sentence is a link**, under the story's name. `{@link Name other words}` says something else. A file that is imported whole leads to its docs page, or without one to its first story. A link to a web page is Markdown's own. In code, a link and a block are text.
- **A name is what TypeScript takes it for**: a story the file exports, one it imports, or `Stories.Name` of a file it imports whole. So the editor goes to it and a rename changes the comment too. TypeScript does not say that a name is wrong; the page does, with the line.
- **It is one row in the sidebar.** The stories of a docs file start with the tag `!dev`: they are tests with an address, a picture and a height like any story, and have no row. `tags: ['dev']` on the meta or on a story gives a row back. (Any title whose docs page is all the sidebar shows of it is one row, whichever way the page is made.)
- **Without a `component`** every story brings its own `render`. A page can also have no stories at all.
- **It works with every renderer**, because nothing about it is a renderer's: `*.docs.ts` in a Vue project, and with `@turbobook/tanstack-cloudflare` a page of the app next to a diagram in React.
- **How**: `plugin/docs-comment.ts` reads the comment into the same `DocsPart`s an MDX file is split into, so the endpoint, the page and the static build know of one kind of page. The file needs no transform: a story page loads it like any story file.

**To know.** Every line of the comment starts with a `*`, as an editor writes it: without, its indentation is lost, and a nested list with it. The text cannot hold `*/`, which ends the comment (a glob such as `src/**/*.ts` does). HTML in it is left out. An import that only the comment names is still loaded by the story pages where the project has `verbatimModuleSyntax`; `import type * as ThreadStories` is not, and the link is the same. Oxlint's `no-unused-vars` does not count a name in a comment as a use: `oxlint.config.ts` switches it off for these files. A file `Button.docs.tsx` with the title of `Button.stories.tsx` is that component's page. Two stories with one title and one export name are an error that names both files, and so is a story called `Docs` next to a docs page.

### More on every page

**Docs components of the project's own.** An author writes a React component for the manager (its React, its Tailwind classes, or a stylesheet it imports), exports it from the project's manager file, and imports it in MDX from there:

```tsx
// .turbobook/manager.tsx
export { Callout } from './Callout.tsx';
```

```mdx
import { Canvas } from 'turbobook/blocks';
import { Callout } from '../../.turbobook/manager';
import * as ButtonStories from './Button.stories';

<Callout tone="tip" title="Where it runs">
  Markdown in it, **as anywhere**.

  <Canvas of={ButtonStories.Secondary} />
</Callout>
```

- **It is the React Server Components model without the directive.** A component crosses as which module and which export (`.turbobook/manager.tsx`, `Callout`, or a path into it: `Tabs.Tab`), its props as JSON, and what it holds as parts. The link imports the manager file in both its entries, the browser's and the server render's, and the page draws `modules[module][name]`, so a docs component is in the first HTML. Markdoc's renderable tree is the same shape; here the binding is by import instead of by tag name, so the editor checks the props and go-to-definition works.
- **Its props are literals.** A function, a story or a spread cannot cross and is said on the page; a story goes inside it, as a `<Canvas>`. It stands on a line of its own or inside another docs component, not in a sentence.
- **Each is drawn inside an error boundary**: one that throws says so where it stands, and the rest of the page is drawn. A static build stops on it, as on any page the server could not render whole.
- **Importing it from its own file is a mistake that is said**: `import { Callout } from '../../.turbobook/Callout'` would make it the app's code in a frame, and the page says to import it from the manager file.
- **The manager file runs on the server too**, in the render of every page of the manager, not only in the browser. So it touches no `window` or `document` when it is imported: a component may, when it is drawn in the browser.
- An MDX edit is still data and relinks nothing. A change to a docs component relinks the manager, as any change to its source does.
- An addon's docs component comes with the addon contract of SB-2682: its manager entry is then one more module the manager draws from, imported in MDX directly or re-exported by the project's manager file.

**Markdown is GitHub's**, wherever it is written (MDX, a doc comment, a component's description, `<Markdown>`): tables, task lists, and an alert for a quote that starts with `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` or `[!CAUTION]`. An alert inside the author's own JSX stays a quote.

**Headings, contents and code.** Every heading of Markdown gets an id from its text (`rehype-slug`) and an anchor, Storybook's link icon beside it (`rehype-autolink-headings`). A story's heading under `Stories` has Storybook's id, `anchor--<story id>`. The server makes every id unique across the whole page, the Markdown of blocks and the headings they make included: a later one gets `-1`, as within a file. The page's headings of the second and third level are its table of contents, those inside a docs component too; the server lists them in the page's answer, and the one in view is marked as the reader scrolls. The contents stand beside the article only where the article has its full width next to them (from 1192 px): the frames are as tall as they were measured at that width (`REPORT_WIDTH`), and the contents never take width from them. Code is coloured on the server by Shiki, GitHub's light and dark themes, so the manager runs no highlighter: fenced code, `Source` and a story's code. The code under a story that is its component and its args (no `render`) is written by the page from the args as they are now, `<Button label="Go" primary />`, coloured token by token with Shiki's colours, so it follows the controls; any other story shows its code as it stands in its file. A canvas with a toolbar reloads its story and zooms it as Storybook's does; a zoomed frame keeps its height, so nothing under it moves.

**The server's HTML is the whole page.** Prose, every block with what it shows, and every frame at the height its story has: the first screen below is the page before any script ran. What comes after is the stories in their frames. Nothing on the page moves when they arrive (`tools/shift.ts --docs /docs/example-header--docs`: no layout shift).

**A story on a docs page is shown, and not played.** Its frame is the story's page with one more word in its URL, the global `shownOnly` (`SHOWN_ONLY` in the contracts): no play function, no `afterEach`, so no check of an addon either, and none of what those need is loaded. As in Storybook, and for what was measured here: a play function that focuses an element scrolled the whole page to its frame (a page of ten frames, six of them stories that play, was 3,000 px down after load), and every frame ran the accessibility check for a result that no docs page shows. The link in a canvas's toolbar opens the story's own page, where it runs as always.

**On a narrow screen a story has all of its width** (below 600 px, where the sidebar is a drawer): the frame of a `<Canvas>` or a `<Story>` goes from edge to edge. The text, the tables and the buttons under a canvas keep their margin, and so does the author's own JSX, which can be a sentence of the text. A story inside a docs component has the room that component gives it. In the canvas a story with a `viewport` keeps exactly that width there, without the space it has around it on a wide screen.

**In dev a save shows without a reload.** The prose and the blocks: the page's answer is asked again, by the change key `docs:<id>`, and only that answer. The author's JSX: its frame takes Vite's hot update, as for any story file. A new piece of JSX is a new frame. `tools/docs-check.ts` saves all three and looks that neither the manager nor the frame was loaded again.

**What is wrong is said on the page**, where the piece stands, with the line, and the rest of the page is shown:

```
<Story> on line 30 is inside something else. It is drawn by the manager, so it stands on its own in the file, or inside a
docs component of the manager: not inside your own JSX, which runs on a story page, and not inside a sentence, a list or a quote.

<Canvas> on line 12: its prop `of` is `pick()`, which is neither a literal nor something this file imports.
A block is drawn by the manager, from data, and none of this file runs there.
```

**JSX inside a sentence** takes its paragraph with it into a frame, since the paragraph is then the author's code. The server warns, with the line. On the story page only what Markdown made is styled as docs text, element by element (`src/shared/prose.css`, which the manager uses for a whole page): the author's components there look as the app makes them look.

**What it costs**, on the static build, against `main` before this, where the same page was Markdown read as data. `pnpm node tools/docs-cost.ts <base> <page>`: the median of 9 loads in a browser with nothing cached, bytes over the wire. All of it is in `tools/results/docs-cost.json`.

| The Introduction page                   | `main`: Markdown | Now: MDX, with one piece of JSX added |
| --------------------------------------- | ---------------- | ------------------------------------- |
| The page's HTML                         | 11.0 KB          | 11.4 KB                               |
| The manager's requests, and their bytes | 9, 355.3 KB      | 9, 356.6 KB                           |
| Of that, JavaScript                     | 236.0 KB         | 236.4 KB                              |
| Frames                                  | 1                | 2                                     |
| Files the frames fetch, and their bytes | 13, 245.5 KB     | 16, 67.4 KB                           |
| The text is painted                     | 40 ms            | 40 ms                                 |
| The stories in view are shown           | 88 ms            | 91 ms                                 |
| Their runs are over                     | 159 ms           | 91 ms                                 |
| Layout shifts                           | 0                | 0                                     |

- **MDX costs the manager 0.4 KB of JavaScript** and no request: the compiler runs on the server, and the page's content travels in its HTML.
- **A piece of the author's JSX costs a frame**: 4 files and 4.6 KB of its own (among them its page, its entry and the file's module), next to what any story page loads, and no time that this measures: 88 and 91 ms are one frame of the screen apart.
- **The frames fetch 178 KB less and their runs end sooner**, because a docs frame no longer loads and runs the accessibility check. While it still did (`tools/results/docs-cost-tested.json`): 17 files and 250.1 KB, runs over at 168 ms.
- **A page of many frames**: the written page of Header, 6 frames with all of them in view, has its stories shown at 117 ms; the generated page of Swatch, 24 frames, at 183 ms, where `main` has 180 ms and the runs over at 425 ms. No task on the page's thread, which the manager and its frames share, was longer than 50 ms.
- **A generated page's HTML grew**: Button 11.0 to 13.7 KB, Swatch 12.7 to 14.9 KB. The rows of its controls and the code of every story are data of the page now.
- **What the accessibility check cost a docs page**, before a docs frame stopped running it: 183 KB once, and about 11 ms of the shared thread per frame. The runs of 6 frames were over at 238 ms with the addon and 112 ms without, those of 24 frames at 445 ms and 179 ms.

**Where it breaks with Storybook's MDX**, on purpose:

- A block cannot be inside the author's app JSX, nor that JSX inside a block. A `<Canvas>` in a grid is a docs component of the project's own with the canvas inside it.
- A block's props are literals and imports. No `of={stories[0]}`, no function, no `parameters.docs` that is code.
- The blocks are imported from `turbobook/blocks`. `real/.storybook/main.ts` points that at Storybook's own, so both read `host/src/stories/*.mdx`.
- A component has one written page: a file with `<Meta of>` and the tag `autodocs` in the story file is an error in Storybook, and here the written page is taken.

**To know.**

- **A frame's height is what a run through Vitest measured, for a run that played.** A story that grows while it plays (12 of the 68 here) therefore has a frame on a docs page that is taller than the story it shows: 46 px of white under `Fixture/Notice`'s stories. Never shorter, and nothing moves. Where a frame's height comes from is being decided apart from this piece; it is in one place, `Frame` in `docs.tsx`.
- Markdown in a frame, and anything else the project gives no font, is in the system's font (`src/preview/style.ts`): the manager's own font is a file of the manager. The rule is in the first cascade layer of the page, so any rule of the project goes over it.
- An MDX file that does not parse leaves the index as it was, with the reason in the terminal, like a story file that does not parse. Its page shows what it last was. A file that never parsed has no page yet, and when there is no index to keep (at startup, in a build) the reason is the answer.
- **The transform takes every MDX file under the `stories` globs**, in the app's own Vite pipeline, and the default globs now have `src/**/*.mdx`. An app that renders MDX files of its own names other globs for its docs pages: such a file would reach the app as the module of a story page, which draws nothing.
- An inline story is a story to the server too: a static build runs it, with the accessibility check, and its status is kept. Nothing shows that status.
- The module code of an MDX file is JavaScript, not TypeScript, as in MDX itself.
- A zoomed frame shows what fits in its height: zoomed in, the bottom of the story is cut, as in Storybook.

Not there: `Unstyled`, `useOf` and the blocks for design tokens, a second written page per component (`<Meta name>`), and a story's code written from its args when it has a `render` of its own (Storybook fills a template of it).

`host/src/stories/Introduction.mdx` is a page of its own with the host's docs component `Callout` (`host/.turbobook/`), `Header.mdx` a component's page with every block and JSX in a sentence, `Notice.mdx` a page of stories that play, and `host/src/changes/optimistic-comments.docs.tsx` a page in TypeScript. The stories `Pages/Docs` draw the page itself: its toolbar, zoom, a docs component and one that throws. `tools/docs-check.ts` checks them, in dev and with `--static`, and `packages/turbobook/plugin/mdx.test.ts` holds the rules of the split.

## Runs outside the tab: Vitest

**A story runs itself** (`src/preview/run.ts`). `story.run({ canvas, state, name, … })` is CSF4's `run`, and the one place that knows the order of a run: the cleanups of the story before it, the loaders, the `beforeEach` hooks, the story shown, its play function, the `afterEach` hooks (the accessibility check is one), and what each of those reports. It knows no renderer; React's `react.tsx` adds `render` and hands every story `run: (options) => runStory(story, options)`. It applies what makes a story look as it does (the layout class and the painted globals on `body`), and leaves the rest of the document to its caller. Two callers, and nothing else runs a story:

- **the story page** (`page.ts`): it reads the URL, loads the entry, replaces the run before it, writes an error where the story would be, and takes hot updates. A tab, alone or in the manager's frame.
- **a Vitest test** (`plugin/vitest/host.ts`), in Vitest's own page, which is then the story's document and its host at once. It makes the story page's root and error element with the same stylesheet (`style.ts`), hears the run through `hearAs` of the channel as the manager hears a frame, keeps the facts of its run in the test's `meta`, fails when a fact says `error` and the story is a test, and with pictures compares `document.body` with the picture kept of it (`toMatchScreenshot`).

**A story file is a test file** under Vitest. The plugin hands Vitest a project named `turbobook` (`injectTestProjects`, extending the config the plugin is in), whose tests are the story files, and adds one test per story at the end of each, in Vitest's server only. Lines of the author's file stay where they were:

```ts
import { runStory as __turbobookRun } from '/@fs/…/plugin/vitest/host.ts';
import { test as __turbobookTest } from 'vitest';
__turbobookTest('Primary', (context) =>
  __turbobookRun(
    Primary,
    { id: 'example-button--primary', name: 'Primary', test: true, screenshot: true },
    context,
  ),
);
```

What another module imports from a story file is the file's code without its tests (`?story`), and so is what a story page loads under Vitest. A story that shows another story in a frame (the manager's own stories) gets a story page from Vitest's server too, at its root. A config that lists its projects itself lists this one: `await storiesProject()` from `turbobook/vitest`. `vitest list` finds no tests without `--staticParse=false`: they are added by a transform, as in Storybook's addon.

**Who asks.** `vitest` on a command line or in an editor (`pnpm test:stories` here: every story that is a test). The dev server, for the test widget, watch mode and anyone at its addresses, and the static build: they have a runner (`plugin/vitest/runner.ts`) that starts Vitest in a process of its own (`runner-process.ts`), because a Vitest takes the process it is in (it exits on a signal and on an unhandled rejection). That Vitest has the project's own Vite config and the asker's mode, so it compiles what the tab compiles. For a static build that means the stories run as Vite serves them unbundled, in the build's mode, and not the bundled files the build writes. It has no file watcher, and is told which files changed since its last run. It runs the asked stories by file and test name (`createSpecification(file, { testNames })`), a few files at a time, and every story, `!test` and a docs page's inline story too (`TURBOBOOK_EVERY_STORY`). It is kept between runs and stops after a minute without one. A story file that does not load is a failed `core/render` of each of its stories. A place a fact names (where a play function failed) is named from the project's root, as the dev server names it.

**Pictures** (`screenshots` of `turbobook()`): a test compares the story with its picture in `__screenshots__` next to the story file, on the platforms pictures are kept for: Linux by default, which is CI's. Elsewhere it runs as a test without one. With `true` every story has one, unless it is tagged `!screenshot`; without it only a story tagged `screenshot`. The runs of the dev server and the build make no pictures. A picture is of the fonts the page asks for: under Vitest a font that a page may leave out (`font-display: optional`) is waited for, in the test's page and in a story page in a frame of a story, and a test loads every font its document declares before the story is shown. Without that, about one picture in a hundred differed between two runs on CI. CI makes them: the workflow **Pictures** runs `vitest run -u` on Linux, removes the pictures of stories that have none any more (removed, renamed or tagged `!screenshot`: `tools/prune-pictures.ts`, a reporter, since Vitest never removes a picture), and commits what changed; the job `check` compares them (`pnpm test:stories`). To keep a Mac's too: `screenshots: { platforms: ['linux', 'darwin'] }`, and someone runs `-u` on a Mac.

**The same facts from both callers.** Every story was run both ways, each fact of the two compared (4 December 2026, 242 stories, 1,080 facts): 1,068 are the same. What differs is where a story runs, not how:

- The stories of one file share Vitest's page, one after another, as they share the manager's frame when someone clicks through them. What one leaves in the document the next one sees: module state (a story frame's map of the heights it measured), what a component leaves on `body`. A fresh story page has none of that.
- A frame inside a story (the manager's own stories, a docs page's frames) loads at its own pace: its height, and whether it had loaded when the story moved on, differ between any two runs.
- A height of 1 to 6 px in a few panels with something that animates; two runs of the story page differ there too.

Not there: a check that runs this comparison, and `parameters.isolate` under Vitest (a story that needs a document of its own gets one only on its story page).

## Reports: what a story says once it has run

The server reads the list of stories from their source text: ids, titles, names, tags. It cannot read a story's values that way. Args that are spread, imported or computed, the layout a story composes and a story's height exist once the story has run. So the server keeps what the runs someone asked for said: through Vitest ([Runs outside the tab](#runs-outside-the-tab-vitest)).

- **A report** is a fact a run of a story states: `core/prepared` (its args, argTypes and parameters as its code composed them), `core/height`, `core/render` (how the run ended, and whether it was the play function that failed), `core/test` (how the story's test went, with its steps), and what an addon's half on the story page reports, such as `a11y/result`. The shapes are in the contracts. What a play function did step by step is a stream, `core/steps`, and stays in the tab; `core/test` is the same steps once more, when they are complete.
- **Nothing runs because a page was read.** A read answers with what is kept, at once. A story nobody ran yet has no reports: its page is served without them, and the tab fills in what its own story page says.
- **Only runs someone asked for write these.** A tab's own reports stay in the tab. What a run reports replaces everything that was kept of its story.
- **A report is valid for one revision** (`plugin/revisions.ts`). The revision of a story is a hash over everything its story file loads, read from Vite's module graph without running any of it. Every module counts by what Vite compiled it to, which is the code a browser is served at that moment; nothing below a stylesheet is looked at. A report of another revision is never served.
- **The reports are kept** in `node_modules/.cache/turbobook/reports.json`. After a restart the server computes the revisions again, and every report that still matches is used as it is.
- **The change signal** (`plugin/signal.ts`, server-sent events on `/_events`) tells an open manager what changed: `{ epoch, key, paths }`. The keys are `index`, `project`, `statuses`, `tests`, `story:<id>`, `docs:<id>`, `component:<file>`, `file:<file>` (a file of the project an answer read as text: the Markdown a docs page imports, the story file a component's answer opens with) and `link`. The server learns which keys an answer is computed from while it makes the answer, so a signal names the answers to ask again, by their addresses (`paths`), and a manager keeps no record. It asks again for the ones it holds: at once when they are on screen, and otherwise when they are next shown. A page says where the signal was when it was made (`?after=`), so it hears what changed since and nothing of before; a connection that dropped gets what it missed when it connects again.

What the server can say, and which keys each depends on (in `plugin/server-api.ts`, apart from how it is served). An endpoint is handed these as `c.var.turbobook`; the addresses the manager reads are in [The manager's data](#the-managers-data).

|                                                                                                                      | Depends on                        |
| -------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `index()`: the list of stories and docs pages                                                                        | `index`                           |
| `story(id)`: the entry, its revision and the valid reports of its last run                                           | `story:<id>`, `index`             |
| `docs(id)`: a docs page with its parts, as the split made them of its MDX file                                       | `docs:<id>`, `index`              |
| `markdown(text)`: Markdown as the HTML it stands for. The server has the compiler; an endpoint is linked without one | nothing                           |
| `text(file)`: a file of the project as it is on disk now: the Markdown a docs page imports                           | `file:<file>`                     |
| `statuses()`: the status of every story that has one                                                                 | `statuses`, `index`               |
| `found()`: what the kept runs found, by kind of fact                                                                 | `statuses`, `index`               |
| `tests()`: the run someone asked for                                                                                 | `tests`                           |
| `run(storyIds?)`, `stop()`, `watch(on)`: the three writes                                                            | nothing: they are asked, not read |
| `tools()`: the project's own tools, read from the text of its preview file                                           | `project`                         |
| `component(ref)`: a component's props and description                                                                | `component:<file>`                |

`turbobook({ run: false })` runs nothing outside a tab: the test widget then says there is nothing to run the stories with, and a static build is written without what stories report. `run: { concurrency: 2 }` runs fewer story files at a time (4 by default, 8 in a build). A static build fails when a story does not pass its run (it fails, it does not run to its end, or it reports an error), or when nothing can run them; it is written whole all the same. A story tagged `!test` may do any of those, as in Storybook: it is not a test.

What is not there yet:

- Before a run of a story (a dev server that has just started, a file that changed since), the first HTML has none of what it reports. The tab fills in what its own story page says: the Controls and Actions panels get their values a moment after the story has run, and a docs frame whose height nobody knows (it starts at 120 px) takes its story's height when the story is all there. On screen a frame only gets larger after that, where the story would be cut off: on a phone, say, as the runs measure at one width. A story that gets taller because its frame did (`100vh` and a margin) is not followed: it says how tall its window was. A frame goes along with its story for a second after that was shown or got another arg or width, and stays as it is then, so what is in a story later than that can be cut off.
- All stories of one file share a revision, so an edit to one of them runs its siblings again.
- A stylesheet that changes for every story (one new Tailwind class in a shared sheet) changes every story's revision.
- A file a story reads without importing it (a `fetch('/data.json')`, an asset named in CSS) is not part of its revision.
- Component meta comes from TypeScript's types, which follow imports Vite's graph does not have. So a save of any script file asks again for the meta that was handed out.
