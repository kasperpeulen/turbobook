# Storybook from scratch

A prototype of what Storybook could look like if it were designed today. It is a design exploration, not planned work: its value is what it proves and what it costs. The findings are in [REPORT.md](REPORT.md).

The design in one paragraph: Storybook is a Vite plugin in the user's own `vite.config.ts`. The manager is served by their dev server under `/__storybook/`, as a guest with its own React and its own router. The server answers every URL with the complete page for that URL. A story is a page of its own, shown in a frame. Addons contribute routes: a server data function and a component, in two modules.

## Where it is going

The prototype is being moved to version 2 of its architecture. Read these two before you build anything:

- [ARCHITECTURE.md](ARCHITECTURE.md): the runtimes, what crosses between them and why, and who owns which files.
- [packages/sb/src/shared/contracts.ts](packages/sb/src/shared/contracts.ts): the same as code. Everything that crosses a runtime boundary is typed there: page state and both URL formats, the story page protocol, reports, the index and a prepared story, the change signal, the server's reads and writes, and what an addon declares. Sections 1 to 8 are settled; section 9 (what a view is and how it reads) is provisional.

Import the contracts as `sb/contracts`, in the plugin, the manager, the story page and an addon alike. The file has no imports, so it pulls no runtime's code into another. `pnpm test` runs its checks. The code on `main` does not use these shapes everywhere yet: each piece adopts them as it is rebuilt.

## Run it

Node 24 and pnpm. System Chrome is used by the checks, and by the static build to measure story heights.

```sh
pnpm install
pnpm dev                      # builds the manager core, then dev:  http://localhost:6700/__storybook/  (the host app is at /)
pnpm build                    # builds the manager core, then the static build into host/storybook-static
pnpm serve                    # serves it on http://localhost:6701/ with a plain file server
```

To keep servers running after the shell is gone, use `tools/dev.sh` and `tools/static.sh` instead: they start detached, on all interfaces, and restart what already runs.

**Working in a second checkout?** Give it its own ports: `PORT=6710 pnpm dev`, `STATIC_PORT=6711 pnpm serve`, and the same variables for the two scripts. Ports 6700 and 6701 belong to the main checkout.

Things that will bite you otherwise:

- **After a change in `packages/sb/src/manager`, run `pnpm core`.** The manager core is prebuilt into `packages/sb/dist` (not in git); the dev server serves that build and reloads the page when it changes. Addons and everything in `packages/sb/plugin` and `packages/sb/src/preview` need no build.
- **After a change in `packages/sb/plugin`, restart the dev server.** Vite does not watch the plugin.
- **After a static build, restart the file server** (`tools/static.sh`). It reads the list of files once.
- Only one dev server per checkout: Vite refuses a second one for the same project.
- If the dev server answers 500 for a chunk after `pnpm core` (the build renamed it), restart the dev server.

## What is where

| Path | What |
| -- | -- |
| `host/` | The user's app: Vite 8, React 18.3.1, `@vitejs/plugin-react`. `storybook()` is one line in its `vite.config.ts`. Stories are CSF4. |
| `packages/sb/plugin/` | The Vite plugin: environments, dev middleware, story index, static build. Runs on the user's machine. |
| `packages/sb/src/manager/` | The manager core: React 19, React Router 8.5 as a library, shadcn/ui on Base UI. Prebuilt by `scripts/prebuild.ts`. |
| `packages/sb/src/manager/components/sidebar/` | The sidebar's parts: the tree, the search, the tag filter, the settings menu. `shared/tree.ts` holds what the server and the browser both do with the rows. |
| `packages/sb/src/manager/shortcuts.ts` | The keyboard shortcuts: one table, one key listener. A component supplies what its shortcuts do. |
| `packages/sb/src/preview/` | The story page: CSF4 for React (`definePreview`, `preview.meta`, `meta.story`), `fn()`, and the page script. |
| `packages/addon-controls`, `addon-actions`, `addon-docs` | Addons. Each is an `addon.ts` that declares routes, a server loader and a component. They are compiled on the user's machine. |
| `packages/component-meta/` | The seam around Storybook's own React component meta extractor. |
| `tools/` | Measurements: `measure.mjs`, `profile.mjs`, `shift.mjs`, `docs-measure.mjs`, `e2e.mjs`, `state-checks.mjs`, `sidebar-checks.mjs`, `sidebar-scale.mjs`, `generate.mjs`. |

## Check it

```sh
pnpm typecheck
pnpm test                                            # the contracts: URL formats and the encoding, no server needed
pnpm check                                           # against the dev server: the three ways state changes, the state checks, the sidebar checks
node tools/e2e.mjs http://localhost:6701 --static    # the same without a server
node tools/state-checks.mjs http://localhost:6701 --static
node tools/shift.mjs http://localhost:6701 static    # layout shifts on a docs page, blank frames on a story switch
node tools/sidebar-checks.mjs http://localhost:6700/__storybook   # search, tree keys, shortcuts (also from inside a story), tag filter, settings pages
```

`pnpm test` is Node's own runner over `packages/**/*.test.ts`. Node strips the types and knows no JSX, so it can test what has no `.tsx` in its imports (`src/shared`, most of `plugin`): a test that imports a `.tsx` module fails, and a `*.test.tsx` is not found at all. Tests of components need a runner that is not here yet.

`pnpm check` takes `PORT`. The scripts print JSON; `problems` should be empty, `jumpedBack` false, and `shift.mjs` should report no layout shifts and no blank periods.

## Measure it

```sh
node tools/measure.mjs http://localhost:6701 static  # HTML without JavaScript, request waves, JavaScript bytes
node tools/profile.mjs http://localhost:6701/story/example-button--primary/controls --label static --net fast4g
node tools/docs-measure.mjs http://localhost:6701    # a docs page with 24 story frames: timing and memory
node tools/generate.mjs 2000 && (cd generated/large && npx vite build --mode storybook)
node tools/serve.mjs generated/large/storybook-static 6701 & node tools/sidebar-scale.mjs http://localhost:6701   # the sidebar with 2,000 stories
```

Results of the runs in the report are in `tools/results/`.
