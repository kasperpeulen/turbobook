# Working on Turbobook

How to run the repository, what is where, how to check and measure it, and how to compare it with the real Storybook. What Turbobook is and why it is built this way is in the [README](../README.md); how each part works in detail is in [reference.md](reference.md); the rules for builders are in [AGENTS.md](../AGENTS.md).

- [Run it](#run-it)
- [Install it in another project](#install-it-in-another-project)
- [What is where](#what-is-where)
- [Check it](#check-it)
- [Compare it with the real Storybook](#compare-it-with-the-real-storybook)
- [Measure it](#measure-it)

## Run it

pnpm. `pnpm install` brings Node 26 with it (`devEngines.runtime` in `package.json`), and everything started through pnpm runs on that Node: a tool by hand is `pnpm node tools/<script>.ts`. System Chrome is used by the checks, and by the dev server and the static build to run every story once (see [Reports](reference.md#reports-what-a-story-says-once-it-has-run)).

```sh
pnpm install
pnpm dev                      # http://localhost:6700/__turbobook/  (the host app is at /)
pnpm build                    # the static build, into host/turbobook-static
pnpm serve                    # serves it on http://localhost:6701/ with a plain file server
```

**From a terminal, or as an agent**: `cd host && pnpm exec turbobook` lists what there is to ask, and `pnpm exec turbobook component/example-button` asks one thing. It asks this checkout's dev server when one runs, and otherwise starts the project in its own process. See [The command line and the Node SDK](reference.md#the-command-line-and-the-node-sdk).

To keep servers running after the shell is gone, use `pnpm node tools/dev.ts` and `pnpm node tools/static.ts` instead: they start detached, on all interfaces, restart what this checkout already runs there, and return once the server listens. A port that another process holds (another worktree's server) is refused, naming it, and a server that does not start says why, from its log. The server is started by `tools/launch.ts`, so on macOS it outlives the agent's task that ran the script. When a task ends, T3 Code kills, without a word, what the task left behind: the descendants it saw (it looks once a second while the task works), and every process started since that carries the task's mark in its environment (`T3CODE_CLAUDE_CLI`), wherever it hangs in the tree. `launch.ts` starts the server without that mark and exits at once, so the server is neither. (A poll that falls in the few milliseconds before `launch.ts` exits would still see it: rare, not impossible.) On Linux, T3 Code runs the agent in a systemd scope and stops it with everything in it, so there a server an agent starts this way still ends with its task. Its log (`/tmp/turbobook-dev-<port>.log`) starts with when it was started, and a dev server that Vite closes (on `SIGTERM`, or at the end of its input) writes when it stopped. A log that ends without that line and without an error is of a server that was killed.

**Working in a second checkout?** Give it its own ports: `PORT=6710 pnpm dev`, `STATIC_PORT=6711 pnpm serve`, and the same variables for the two scripts. Ports 6700 and 6701 belong to the main checkout.

Things that will bite you otherwise:

- **A change in `packages/turbobook/src/manager` or in an addon's manager entry needs nothing.** The dev server links the manager again (about 0.2 s), and reloads the page. There is no build step to run and no `dist` folder. A link that fails, or one whose addons clash, is printed in the terminal and the page stays as it was.
- **After adding or removing `.turbobook/manager.*`, restart the dev server.**
- **An addon's Node half (`addon.ts`) and its endpoints are part of the config.** A change to the list of addons, or to the project's own addon (`host/addons/file/`), starts the dev server again by itself, as a change to `vite.config.ts` does. A change to those of a package (`packages/addon-a11y`, and the core's own in `packages/turbobook/src/addons`) needs a restart by hand: Vite does not follow a package's files, as for any Vite plugin.
- The dev server's memory grows with every link (about 2 GB after 200 saves). Restart it now and then when you work on the manager all day.
- **After a change in `packages/turbobook/plugin`, restart the dev server.** Vite does not watch the plugin.
- **After a static build, restart the file server** (`pnpm node tools/static.ts`). It reads the list of files once.
- Only one dev server per checkout: Vite refuses a second one for the same project. The two scripts keep their pid files in the checkout, so they never stop another worktree's server.
- **Icons are `@storybook/icons`, drawn on a 14 px grid.** `shadcn add` writes Lucide imports (it has no setting for this set): swap them for Storybook's names, as in `components/ui/dropdown-menu.tsx`.

## Install it in another project

A commit that passes `check`, of a pull request or of `main`, is on [pkg.pr.new](https://pkg.pr.new/~/kasperpeulen/turbobook), a package at a time. A project installs the core, its renderer and its addons, all of the same commit:

```sh
SHA=<commit>
pnpm add -D https://pkg.pr.new/kasperpeulen/turbobook/turbobook@$SHA \
  https://pkg.pr.new/kasperpeulen/turbobook/@turbobook/react@$SHA \
  https://pkg.pr.new/kasperpeulen/turbobook/@turbobook/tanstack-cloudflare@$SHA
```

It needs Node 26. In the repository a package is its TypeScript source, and Node does not run TypeScript in `node_modules`. So `pnpm node tools/pack.ts` writes the packages as they are published into `dist/`: the same files in the same places, compiled one by one. `pnpm node tools/installed.ts <package>@<url> …` then installs them in a copy of `examples/tanstack-cloudflare` outside the repository, runs its stories, makes its static build, and runs `tools/app-check.ts` on its dev server. The job `packages` of CI does both. What TypeScript infers from the routes of the API (Hono's) it cannot write down, so those types are missing there: all of `turbobook/server`, and in `turbobook/manager` and `turbobook/node` the typed client, which is then `any`. A project's config, preview file and stories use none of them.

## What is where

| Path                                                                | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `host/`                                                             | The app of this repository, and its one Turbobook: Vite 8, React 19, `@vitejs/plugin-react`. `turbobook()` is one line in its `vite.config.ts`. It shows its own examples and fixtures and the stories of the packages. Stories are CSF4. See [One Turbobook for the repository](#one-turbobook-for-the-repository).                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `packages/turbobook/plugin/`                                        | The Vite plugin: the link of the manager (`link.ts`), dev middleware, story index, static build, and the reports (`revisions.ts`, `reports.ts`, `signal.ts`), the run someone asked for (`tests.ts`), and Vitest behind it (`vitest/`: the test of a story in Vitest's page, the project of the stories, and the process that runs them for the dev server and the build). Runs on the user's machine.                                                                                                                                                                                                                                                                                                                                                                                  |
| `packages/turbobook/src/manager/`                                   | The manager core: React 19, TanStack Router and TanStack Query as libraries, shadcn/ui on Base UI. Plain source with normal dependencies; linked by `plugin/link.ts`. `router.tsx` is the route table, `read.ts` the typed client, `server.tsx` and `client.tsx` the two sides.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `packages/turbobook/.turbobook/`, `packages/*/src/**/*.stories.tsx` | The stories of the manager's own parts, and the preview file they are made with.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `packages/turbobook/src/server/api.ts`                              | The JSON API: the core's endpoints, and what an addon's server file imports as `turbobook/server`. A Hono app. See [The manager's data](reference.md#the-managers-data).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `packages/turbobook/src/manager/components/sidebar/`                | The sidebar's parts: the tree with the status of its rows, the menu of a story, the search, the filter, the settings menu, the test widget. `shared/tree.ts` holds what the server and the browser both do with the rows.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `packages/turbobook/src/manager/shortcuts.ts`                       | The keyboard shortcuts: one table, one key listener. A component supplies what its shortcuts do.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `packages/turbobook/src/manager/layout.ts`                          | The layout a browser remembers. See [The shell](reference.md#the-shell).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `packages/turbobook/src/preview/`                                   | The story page: its script and what it says to its host, CSF4 and its lifecycle apart from any renderer, and what a play function tests with. See [The story page](reference.md#the-story-page) and [A play function is a test](reference.md#a-play-function-is-a-test).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `packages/turbobook/src/addons/`                                    | What is core: Controls, Actions, Interactions and Docs. The rule: delete a feature's folder, and if what is left (the contracts, the play context, the index) still names it, it is core. They are always there, and a project lists nothing for them (`BUILT_IN` in `plugin/builtin.ts`). Each is still made as an addon is: an `addon.ts`, the function whose Node half names its manager entry with `new URL` and imports its endpoints; a manager entry (`manager.tsx`, `defineManagerAddon`) with its panels or pages; and an `api.ts` with its endpoints where it has any. They import `react`, `turbobook/manager` and `turbobook/server` by name, as an addon in a package of its own does. Docs also has the blocks of a docs page: see [Docs pages](reference.md#docs-pages). |
| `packages/addon-measure`                                            | `@turbobook/addon-measure`, Storybook's measure tool: a switch in its manager entry, and on the story page the boxes of the element under the pointer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `packages/addon-outline`                                            | `@turbobook/addon-outline`, an addon that is a tool: one tool in its manager entry, and a hook on the story page that needs no renderer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `packages/addon-a11y`                                               | `@turbobook/addon-a11y`, Accessibility: the story page's half checks every story with axe once it has run, and reports what it found. See [An addon on the story page](reference.md#an-addon-on-the-story-page) and [Accessibility](reference.md#accessibility). Its panel lists what was found and highlights it in the story: [The Accessibility panel](reference.md#the-accessibility-panel).                                                                                                                                                                                                                                                                                                                                                                                        |
| `host/addons/file/`                                                 | The project's own addon: a folder of the host, not a package, with no build and its own CSS file. It has all three halves (a manager entry, endpoints in Node, a preview entry that reports a fact), so it proves the addon contract for an addon a project keeps in its own folder. Its imports are found from the host.                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `packages/react/`                                                   | `@turbobook/react`, the React renderer: how React shows a story, and in Node (`node.ts`) what a React component's props are, through Storybook's own extractor. See [The renderer](reference.md#the-renderer).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `packages/vue/`                                                     | `@turbobook/vue`, the Vue renderer: how Vue shows a story, the JSX of a docs page, and in Node (`node.ts`) what a Vue component's props and events are, through `vue-component-meta`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `packages/tanstack-cloudflare/`                                     | `@turbobook/tanstack-cloudflare`: a story is a page of a whole TanStack Start app, with its Worker and its database in the tab. See [A story of a whole app](reference.md#a-story-of-a-whole-app-tanstack-start-on-cloudflare).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `examples/vue/`                                                     | A Vue app on Vite with Turbobook: the host's example and fixture components as Vue components, with the same stories, under the same checks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `examples/react-18/`                                                | A React 18 app: it shows the host's example and fixture story files with React 18, while the manager is on React 19.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `examples/tanstack-cloudflare/`                                     | A TanStack Start app on Cloudflare Workers with a D1 database. Its stories are pages of the whole app.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `real/`                                                             | The real Storybook over the host's story files: the other side of `pnpm compare`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `docs/`                                                             | This manual, [how each part works](reference.md), the README's diagrams as data with the program that draws them (`diagrams/`), and two documents kept as history (`history/`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `tools/`                                                            | Every story as the server last ran it, and one story page alone: `stories-report.ts`, `story-run.ts`. Measurements: `measure.ts`, `profile.ts`, `shift.ts`, `docs-measure.ts`, `e2e.ts`, `state-checks.ts`, `sidebar-checks.ts`, `shell-checks.ts`, `sidebar-scale.ts`, `project-addon.ts`, `link-time.ts`, `save-to-seen.ts`, `generate.ts`, `build-size.ts`, `panel-link.ts`. The UI comparison: `compare.ts`, `screens.ts`.                                                                                                                                                                                                                                                                                                                                                          |

## One Turbobook for the repository

There is one project, `host/`, and everything that has a story is in it. Its `vite.config.ts` lists the stories of the packages before its own:

```ts
stories: ['../packages/turbobook/src/manager/components/ui/*.stories.tsx', '../packages/*/src/**/*.stories.tsx', 'src/**/*.{stories,docs}.tsx', 'src/**/*.mdx'],
```

**The order of the patterns is the order of the sidebar.** A section is placed by the first pattern that has a story of it. The sections of one pattern, and what is in a section, are sorted by name. A file belongs to the first pattern that names it, so a narrower pattern in front puts its section first.

| Section                        | What                                                                                                                                                          | Where the stories are                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Shadcn                         | The 12 shadcn/ui components the manager has, every variant and state, each with a docs page                                                                   | `packages/turbobook/src/manager/components/ui/*.stories.tsx`                                  |
| Pages                          | A docs page                                                                                                                                                   | `packages/turbobook/src/addons/docs/docs.stories.tsx`                                         |
| Panels                         | Controls (every control type, the table, the wired panel), Actions, Interactions (the panel, and a call as it is written)                                     | `packages/turbobook/src/addons/*/*.stories.tsx`                                               |
| Shell                          | The whole shell, the brand, a tool, the toolbar, the resizer, the story frame, a story's page, the settings pages (About, Keyboard shortcuts), the error page | `packages/turbobook/src/manager/components/*.stories.tsx`, `src/manager/routes/*.stories.tsx` |
| Sidebar                        | The whole sidebar, the tree, the search, the tag filter, the settings menu                                                                                    | `packages/turbobook/src/manager/components/sidebar*`                                          |
| Example, Fixture, Introduction | The app's own: Storybook's example components, and the stories the checks in `tools/` run against                                                             | `host/src/stories`                                                                            |
| Changes                        | The example of a docs page in TypeScript, `*.docs.tsx`, and the component it is about                                                                         | `host/src/changes`, `host/src/comments`                                                       |

**Two preview files, and a document for each.** The app's stories are made with `host/.turbobook/preview.tsx`, the manager's with `packages/turbobook/.turbobook/preview.tsx`, which brings the manager's stylesheet (Tailwind, with its reset) and a manager for the story to live in. A story page holds the stories of one preview file: going to a story of the other one loads a fresh document (`src/preview/page.ts`), so an example is never shown with the manager's reset on it. In CSF4 that takes no setting: a story file imports its preview.

**One React.** A project has one, and the manager's parts need React 19, so `host/` is React 19 too. That a React 18 project works is no longer shown by anything in this repository.

**A story of the manager renders the real component, in a manager of its own.** A part of the manager reads three things from the world around it: where the router is, what the server answers, and what the story pages of the tab reported. A story says those three, and gets the real ones (`packages/turbobook/.turbobook/in-manager.tsx`): the manager's router on a history in memory, its cache with the answers in it, its store of reports. Nothing of the component is stood in for.

```tsx
import { at, inManager } from '../../turbobook/.turbobook/in-manager.tsx';
import preview from '../../turbobook/.turbobook/preview.tsx';

const meta = preview.meta({
  title: 'Panels/Controls/Panel',
  component: ControlsPanel,
  parameters: inManager({
    path: 'story/$storyId', // the route, a panel under a story: `useParams()` has `storyId`
    url: '/story/example-button--primary', // where the router is; `at(url, { globals: { theme: 'dark' } })` adds a query
    answers: { 'controls/example-button--primary': { rows, args, props: [] } }, // what the server answers, by address; any other address answers 404
    reports: [{ def: reports.render, storyId, value: { phase: 'played', ms: 12 } }], // what a story page reported
  }),
});

export const Default = meta.story({
  play: async ({ canvas, userEvent, expect, waitFor, loaded }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Set label' }), '!');
    // The story's own router: a control changed the session, and the URL followed.
    await waitFor(() =>
      expect(loaded.manager.router.state.location.search.args).toEqual({ label: 'Button!' }),
    );
  },
});
```

- **`inManager()` is said whole.** Parameters are merged key by key all the way down, which suits settings and not data: a story's answer would keep the fields its meta's answer has. So what `inManager` returns is not a plain object, which a merge replaces.
- **A story of a route** hands over the route's `loader` too (`inManager({ loader })`): it asks before the component reads, and a problem it meets is shown as the manager shows it. A story with an `<Outlet />` in it, the shell, says what is inside (`inManager({ page })`).
- **A frame in a story shows a real story page**, one of this Turbobook itself (`SHOWN` in `.turbobook/fixtures.ts`). Such a story keeps the accessibility check out of the frame (`NOT_IN_FRAMES`): what is in it is checked as its own story.
- **The theme menu** of the toolbar sets `data-theme` on the story page's root element. The manager's palette is `light-dark()` pairs on `color-scheme`, which follows the system and which an element with `data-theme` overrides (`src/manager/styles.css`), so no story depends on the system's setting.
- **A story page has a storage of its own** while a story of the manager is shown (`ownStorage` in the preview file). A story page is on the origin of the manager that shows it, and here both are a manager: a story that resizes a sidebar would otherwise resize the real one.
- **The accessibility check waits for animations to end** (`settled` in the preview file, an `afterEach` that runs before the addon's): a menu that is half faded in fails on contrast.
- **A test asks for no motion.** The browser of a run through Vitest prefers reduced motion (`plugin/vitest/project.ts`), and the manager honours it (`src/manager/styles.css`): a menu, a tooltip and the test widget's card are open or gone at once. So a test does not wait on a fade, which a slow machine plays for longer, and it cannot pass by catching a popup on its way out. What a test still waits for is a timer of the component itself, such as a tooltip's delay.
- **A story is shown as wide as its frame is**, and under 600 px the manager has another layout. A story cannot ask for a viewport of its own, so a test of the wide layout asks first (`isWide()`), and the story of the shell goes through the sidebar's drawer on a narrow screen. A run through Vitest is wide (958 px): the narrow half of such a test runs when someone looks at the story on a phone, or picks a viewport in the toolbar.
- **For a screenshot**: nothing on screen comes from a clock or a random value. Two things still follow the machine: the browser's own file and date fields are written in its language, and a font that is not there yet is not swapped in.

```sh
pnpm node tools/stories-report.ts http://localhost:6700/__turbobook                        # every story as the server last ran it; the first of `pnpm check`
pnpm node tools/story-run.ts http://localhost:6700/__turbobook shadcn-button--default      # one story page alone: its steps, its failure, its violations
```

The report fails on a story that did not run to its end, and on one that failed, unless it is tagged `!test`: some fixtures are there to fail.

**The demo** is the static build of this project: CI deploys `main`'s to https://turbobook.vercel.app after every merge, and a pull request's to a preview. Vercel serves the files and builds nothing, because the build runs every story in a browser.

Not there: a story of the document the root renders (a story lives inside a document), a test of a drag of the resizer (a play function's pointer is not a real one), and stories of the project's own addon. The Accessibility panel and the menu of a story in the sidebar have no stories yet.

## Check it

```sh
pnpm typecheck
pnpm test                                            # the contracts, revisions, the report store, the change signal, argTypes, the rules of the sidebar tree and its statuses, the rows and the debugger of the Interactions panel, the split of an MDX file: no browser needed
pnpm check                                           # against the dev server: the three ways state changes, the state checks, the sidebar checks, the shell checks, the project's own addon, the story page, the Interactions panel, the accessibility addon and its panel, the sidebar's statuses, docs pages, the test widget
pnpm check:static                                    # the same against the static build that `pnpm serve` serves, as far as it needs no server
PROJECT=examples/vue PORT=6710 pnpm check            # the same checks against an example app (tools/project.ts); start its servers with the same PROJECT:
PROJECT=examples/vue PORT=6710 pnpm node tools/dev.ts && pnpm --dir examples/vue build-turbobook && PROJECT=examples/vue STATIC_PORT=6711 pnpm node tools/static.ts
pnpm --dir examples/tanstack-cloudflare dev   # port 6730, and next to it:
PROJECT=examples/tanstack-cloudflare pnpm node tools/app-check.ts   # stories that are pages of a whole app: a switch, the app used by hand, the address bar, another url in Controls, also typed key by key, a background, a docs page of several apps, another viewer in the toolbar, a file that is saved (add http://localhost:6731 --static for its static build, and --browser webkit)
pnpm node tools/reports-check.ts http://localhost:6700/__turbobook   # values in the first HTML, a save reaches exactly its stories, a dropped connection
pnpm node tools/e2e.ts http://localhost:6701 --static    # the same without a server
pnpm node tools/state-checks.ts http://localhost:6701 --static
pnpm node tools/shell-checks.ts http://localhost:6700/__turbobook     # the shell: remembered layout before the JavaScript, shortcuts, drags, drawers (add --static for the build)
pnpm node tools/project-addon.ts http://localhost:6701
pnpm node tools/shift.ts http://localhost:6701 static    # layout shifts on a docs page, blank frames on a story switch
pnpm node tools/sidebar-checks.ts http://localhost:6700/__turbobook   # the first paint, what the tree says to a screen reader, its keys, shortcuts (also from inside a story), search, tag filter, typing in a control, settings pages
pnpm node tools/sidebar-checks.ts http://localhost:6701 --browser webkit   # the same in another engine (also `firefox`)
pnpm node tools/controls-check.ts http://localhost:6701   # every control of the Controls panel, used against the story it changes
pnpm node tools/session-check.ts http://localhost:6701 --static   # args per story, globals, and both URLs against the contract's URL functions
pnpm node tools/story-page.ts http://localhost:6700/__turbobook   # the story page and its protocol: alone, play functions that test, in the manager, hot updates (--static for the build, --browser webkit, --no-navigation, --only alone,play,manager,hot)
pnpm node tools/toolbar-check.ts http://localhost:6701 --static   # the toolbar on every page before any script ran, and every tool against the story, the session and both URLs
pnpm node tools/a11y-check.ts http://localhost:6700/__turbobook   # the accessibility addon on the story page: what it reports, `parameters.a11y`, the highlight by URL, the first paint, the same result from a run through Vitest, in dev (the static build's address and --static for the build, --browser webkit)
pnpm node tools/interactions-check.ts http://localhost:6700/__turbobook   # the Interactions panel: the steps in the first HTML, how they read, a failure, the tab, the step debugger against the story, a press in the manager while a play function types (--static, --browser webkit)
pnpm node tools/a11y-panel-check.ts http://localhost:6700/__turbobook   # the Accessibility panel: the findings in the first HTML, a rule and its elements, the tab, the highlight against the story, a story that changed (--static, --browser webkit)
pnpm node tools/statuses-check.ts http://localhost:6700/__turbobook   # the sidebar's statuses: the marks in the first HTML, the filter by status, the menu of a story, statuses that arrive later (--static, --browser webkit)
pnpm node tools/tests-check.ts http://localhost:6700/__turbobook   # the test widget: a run of every story, of a component and of one story, progress, stop, watch mode, what was found (--static; --shots <folder> for pictures)
pnpm node tools/docs-check.ts http://localhost:6700/__turbobook   # docs pages in MDX: the first HTML, the author's JSX on a story page, blocks that work, a save that shows without a reload (--static for the build)
```

`pnpm test` runs `packages/**/*.test.ts` on Vitest, in Node: no page and no project (`vitest.config.ts`). A component is tested by its stories, which are Vitest tests too: `pnpm test:stories` runs every story that is a test, in Chrome, as `vitest run` in `host/` (the project `turbobook`, which the plugin hands to Vitest; `vitest` alone watches). The static build runs every story as well, and fails when one fails. A story that fails on purpose is tagged `!test`.

**Pictures.** On Linux, which is what CI runs, `pnpm test:stories` also compares every story with its picture, kept next to its file in `__screenshots__` (`screenshots: true` in `host/vite.config.ts`; a story tagged `!screenshot` has none). On a Mac a story runs as a test and its picture is not looked at: a picture depends on the machine's fonts and how it draws them. New or changed pictures are made by CI: put the label `pictures` on the pull request, or run the workflow **Pictures** on a branch once it is on `main` (`gh workflow run pictures.yml --ref <branch>`). It runs `vitest run -u` on Linux and commits what changed to the branch. To keep pictures of a Mac too: `screenshots: { platforms: ['linux', 'darwin'] }`, and someone runs `pnpm test:stories -u` on a Mac; each platform has its own files.

The sidebar checks work out what the tree should show from the story index, so adding a story to `host/` does not break them. They run in system Chrome, or with `--browser` in Playwright's WebKit or Firefox (`pnpm exec playwright-core install webkit firefox`).

`pnpm typecheck` checks every TypeScript file of the repository as one program, the root `tsconfig.json`: the packages, the app in `host/` with its own addon, the example apps (the `paths` there are how a file whose folder does not install `turbobook` or `react` finds them), `real/.storybook`, the configs and the scripts in `tools/`. It runs [tsrs](https://github.com/oxc-project/tsrs), the Rust port of TypeScript 7, and `typescript` is the version tsrs ports, so the editor, `pnpm exec tsc --noEmit` and the check are one compiler. `packages/turbobook/tsconfig.link.json` is not a program: it is how the manager's link compiles. Before that it fails on any JavaScript file (`tools/no-javascript.ts`): the scripts are TypeScript that Node runs as it is, typed by the contracts they check. `AGENTS.md` says how one is written. `pnpm check` takes `PORT` and runs the controls, session and toolbar checks too. The scripts print JSON; `problems` and `failed` should be empty, `jumpedBack` false, and `shift.ts` should report no layout shifts and no blank periods.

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

**The stories and the docs pages are shared, two things are not.** A story file imports `turbobook/test` and `.turbobook/preview`, and a docs page imports its blocks from `turbobook/blocks`; for the real Storybook, `real/.storybook/main.ts` points those at Storybook's own. So `host/src/stories/*.mdx` is read by both. What exists twice, and has to be kept in step by hand:

- the preview file: `host/.turbobook/preview.tsx` and `real/.storybook/preview.tsx`, which also lists the addons and declares the theme menu (the prototype declares that in `host/vite.config.ts`). The real one also puts `expect` in the context of a play function, where the prototype has it;
- the story globs and the addons: `host/vite.config.ts` and `real/.storybook/main.ts`. Both have an accessibility addon, and a story's `parameters.a11y` means the same to both;

The run starts by saying whether the prototype has a page for every story and docs page of the real one. It does not check the other way round.

The stories under `Fixture/` are there for this comparison. `EveryControl.stories.tsx` has an arg for every type of control; the panel shows four rows at a time, so the `controls-every-type-…` screens scroll through them. `Counter.stories.tsx` sits deep in the tree, has tags, a play function that passes, one that fails, and a story that throws. Its play functions use plain DOM and `throw`, which both Storybooks have, and click through the context's `userEvent` where there is one, so that the real Interactions panel has a step to show.

Known limits: date and file inputs show in the language of your Chrome, on both sides alike. The docs landmarks are a first pairing: the real Storybook draws a docs page in a frame, the prototype draws it itself.

## Measure it

**The numbers in the README** are in `tools/results/readme/`, one record per day they were measured. They compare Turbobook with the real Storybook over the same story files, both as static sites from the same file server: build both (`pnpm build`, `pnpm --dir real build`), serve each with `tools/serve.ts` on a port of its own, and run `tools/profile.ts <url> --runs 7` (and with `--cpu 4`, and with `--net fast4g`) three times for each, the two sides taking turns. The README gives the middle one of the three medians. `tools/switch-compare.ts <base>` times a story switch the same way on both. When the numbers change, they change in four places, which a comment at the top of the README names.

```sh
pnpm node tools/measure.ts http://localhost:6701 static  # HTML without JavaScript, request waves, JavaScript bytes
pnpm node tools/profile.ts http://localhost:6701/story/example-button--primary --label static --net fast4g
pnpm node tools/docs-measure.ts http://localhost:6701    # a docs page with 24 story frames: timing and memory
pnpm node tools/link-time.ts                             # how long the manager takes to link
pnpm node tools/save-to-seen.ts http://localhost:6700/__turbobook   # from saving an addon file to seeing it
pnpm node tools/generate.ts 2000 && (cd generated/large && npx vite build --mode turbobook)
pnpm node tools/build-size.ts generated/large/turbobook-static   # what a static build weighs: the folder by kind of file, and one page by part
pnpm node tools/panel-link.ts 'http://localhost:6701/story/example-button--primary?panel=actions' actions   # a link to a panel that is not the first: first paint, that panel on screen, the story painted
pnpm node tools/switch-compare.ts http://localhost:6701                # a story switch, click to painted, the same way on Turbobook and on the real Storybook
pnpm node tools/story-switch.ts http://localhost:6700/__turbobook    # a story switch, click to rendered: in place, or --no-navigation for a fresh page each time; --docs for a docs page
pnpm node tools/heavy-preview.ts 1000 && (cd generated/heavy && npx vite --port 6712 --strictPort)   # a host with 1,000 modules behind its preview file, to measure against
pnpm node tools/controls-drag.ts http://localhost:6700/__turbobook      # a range control of Controls dragged: how many states the story shows (--video <dir> records it)
pnpm node tools/navigation-budget.ts http://localhost:6700/__turbobook --browser webkit   # do a page and its frames share one budget of navigations?
pnpm node tools/serve.ts generated/large/turbobook-static 6701 & pnpm node tools/sidebar-scale.ts http://localhost:6701   # the sidebar with 2,000 stories
pnpm node tools/run-cost.ts host/turbobook-static       # what a run of a story costs on a build: JavaScript per story page, first paint, when the run is over
```

Results of the runs in the report are in `tools/results/`; those of the story page in `tools/results/story-page/`.
