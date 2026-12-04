# Storybook from scratch

A prototype of what Storybook could look like if it were designed today. It is a design exploration, not planned work: its value is what it proves and what it costs. The findings are in [REPORT.md](REPORT.md).

The design in one paragraph: Storybook is a Vite plugin in the user's own `vite.config.ts`. The manager is served by their dev server under `/__storybook/`, as a guest with its own React and its own router. The server answers every URL with the complete page for that URL. A story is a page of its own, shown in a frame. Addons contribute routes: a server data function and a component, in two modules.

## Run it

Node 24 and pnpm. System Chrome is used by the measurement scripts and by the static build (to measure story heights).

```sh
pnpm install
pnpm prebuild                 # the publish-time build of the manager core (packages/sb/dist)

tools/dev.sh                  # dev:    http://localhost:6700/__storybook/   (the host app itself is at /)
pnpm --dir host build-storybook   # static build into host/storybook-static (this is `vite build --mode storybook`)
tools/static.sh               # static: http://localhost:6701/               (a plain file server with gzip)
```

Both scripts start their server detached, on all interfaces, and restart it when it already runs. Logs are in `/tmp/storybook-from-scratch-dev.log` and `/tmp/storybook-from-scratch-static.log`.

## What is where

| Path | What |
| -- | -- |
| `host/` | The user's app: Vite 8, React 18.3.1, `@vitejs/plugin-react`. `storybook()` is one line in its `vite.config.ts`. Stories are CSF4. |
| `packages/sb/plugin/` | The Vite plugin: environments, dev middleware, story index, static build. Runs on the user's machine. |
| `packages/sb/src/manager/` | The manager core: React 19, React Router 8.5 as a library, shadcn/ui on Base UI. Prebuilt by `scripts/prebuild.ts`. |
| `packages/sb/src/preview/` | The story page: CSF4 for React (`definePreview`, `preview.meta`, `meta.story`), `fn()`, and the page script. |
| `packages/addon-controls`, `addon-actions`, `addon-docs` | Addons. Each is an `addon.ts` that declares routes, a server loader and a component. They are compiled on the user's machine. |
| `packages/component-meta/` | The seam around Storybook's own React component meta extractor. |
| `tools/` | Measurements: `measure.mjs`, `profile.mjs`, `shift.mjs`, `docs-measure.mjs`, `e2e.mjs`, `state-checks.mjs`, `generate.mjs`. |

## Measure it

```sh
node tools/e2e.mjs                                   # the three ways state changes, against dev
node tools/e2e.mjs http://localhost:6701 --static    # the same without a server
node tools/state-checks.mjs http://localhost:6701 --static
node tools/measure.mjs http://localhost:6701 static  # HTML without JavaScript, request waves, JavaScript bytes
node tools/profile.mjs http://localhost:6701/story/example-button--primary/controls --label static --net fast4g
node tools/shift.mjs http://localhost:6701 static    # layout shifts and blank frames
node tools/generate.mjs 2000 && (cd generated/large && npx vite build --mode storybook)
```
