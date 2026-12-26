# Context for builders

Every builder reads this first. This file is the source: change it here, in a pull request, when a rule or a name changes.

## What this is

Turbobook is a prototype that rebuilds Storybook from scratch, to learn what its ideal architecture is, and above all how fast Storybook could be when built today with the latest best practices. The product owner is a core Storybook maintainer. Nobody uses this yet. Repository: `kasperpeulen/turbobook` on GitHub (public), default branch `main`. The main checkout is `~/code/github/kasperpeulen/turbobook`. Work is tracked in Linear, in issues `SB-…`; the tracking issue is SB-2634.

Three runtimes: the server (a Vite plugin in the user's app), the manager (its own React 19 app, server-rendered, linked as one graph by the plugin) and the story page (an iframe with the user's React). Page state is a URL. The manager talks to a story page by navigating its frame; the page answers with messages. A story run produces reports: facts and streams. Turbobook is Vite only. That is a property of this design (the server is a Vite plugin), not something the product owner asked for.

## What the product owner wants, in his words

- "stop niet totdat alle basale features in het prototype zitten" (do not stop until all basic features are in the prototype)
- "gebruik shadcn base ui voor de ui / Probeer dicht bij de echte ui te blijven van storybook en het er goed uitziet" (shadcn/ui on Base UI; stay close to the real Storybook UI and make it look good)
- "btw about the UI / if you don't have to be completely anal / especially for stuff that doesn't really look good anyway" (it should read as Storybook's; it need not match to the pixel)
- "ik wil het vooral het zo elegant mogelijk" (as elegant as possible: fewer concepts, fewer special cases, fewer moving parts)
- "architectuur moet echt goed doordacht zijn / geen slop" (really well thought through, no slop)
- "vergeet niet dat we modern best practices gebruiken hier / de ideale moderne architectuur" (build what someone starting today would build; check current docs before reaching for a pattern from memory; prefer what the platform and the libraries give over a mechanism of our own)
- "backward compatibilieit niet / we willen vooral leren wat de ideale archietectuur is" (backward compatibility does not count)
- "Ik hou niet van schillen met waterfalls" (for a URL the server returns the complete page; no skeletons or spinners for anything visible on load, no layout shift after first paint). Whether this bends for what only a run of a story can tell is an open question: see question 1 on the tracking issue.
- "waarom hebben we twee manieren om stories uit te voeren? Dat lijkt me een beetje gekig" (one way to run stories)
- "A klinkt als een eigen framework" (established libraries used as libraries, not a framework of ours)
- CSF4 only.

His taste: simple systems, software that feels obvious, YAGNI.

## Rules of the repository, set on 4 December 2026

- **Everything is declared with real imports, the way CSF4 does.** "CSF4 is de enige manier". A project lists an addon as an imported call, `turbobook({ addons: [a11y()] })` and `definePreview({ addons: [a11y()] })`, as Vite and Vitest take plugins. No string names a package, a file or an export where an import can stand, so the type checker, go-to-definition and a rename work, and a wrong name fails where it is written. Where no import can stand (a module of another runtime, which Node must not load) it is `new URL('./file.tsx', import.meta.url)`, checked when the server starts.
- **TypeScript only. No JavaScript files**, also not for scripts, tools, configs or checks. "And please don't use JS / My god / IN which age do you leave / I ask for the ideal architectur / Node can run TS files for a long time". `pnpm typecheck` fails on a JavaScript file, tracked or new (`tools/no-javascript.ts`). What a build writes is in `.gitignore` and does not count.
- **Node 26.** It is declared in one place, `devEngines.runtime` in the root `package.json`. `pnpm install` downloads that Node into `node_modules` and pins its exact version in the lockfile, so no version manager is needed: the Node of your shell only has to run pnpm. Everything started through pnpm runs on Node 26: `pnpm dev`, `pnpm test`, and `pnpm node tools/<script>` for a tool by hand. A bare `node` is the Node of your shell, so do not start a tool that way.
- **The name is Turbobook**, everywhere, also inside the code, and never shorter: no `sb`, no `tb`. "Storybook" means the real Storybook, the product this is compared against.
- **How it is built matters more than that it is built.** "Het gaat niet alleen om dat je het bouwt, het gaat erom vooral om hoe je het bouwt." A piece that sets architecture starts from a design weighed against prior art, with current documentation read, and gets a second opinion on the design, not only a code review of the diff. Its builder shows that design to the orchestrator, who relays it to the product owner, before anything is built on it: a design is not only something a second opinion sees.
- All agents on Fable 5.2 at high effort. No Opus.

## The names

| What                                        | Name                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The core package                            | `turbobook`, in `packages/turbobook`. It is imported as `turbobook/vite`, `turbobook/manager`, `turbobook/server`, `turbobook/preview`, `turbobook/test`, `turbobook/contracts` and `turbobook/blocks` (the blocks of a docs page). It holds no renderer                                                                                 |
| A renderer package                          | `@turbobook/<name>`, in `packages/<name>`: `@turbobook/react` in `packages/react`, `@turbobook/vue` in `packages/vue`, and `@turbobook/tanstack-cloudflare` in `packages/tanstack-cloudflare`, whose stories are pages of a whole app. A project's preview file imports `definePreview` from it; Node loads its `@turbobook/<name>/node` |
| An addon package                            | `@turbobook/addon-<name>`, in `packages/addon-<name>`. Its default export is a function, `a11y()`; its other entries are `<package>/preview` and `<package>/manager`                                                                                                                                                                     |
| The plugin, in a project's `vite.config.ts` | `turbobook()` from `turbobook/vite`, with `TurbobookOptions`                                                                                                                                                                                                                                                                             |
| A project's own folder                      | `.turbobook/`, with `preview.tsx` and `manager.tsx`                                                                                                                                                                                                                                                                                      |
| Where the dev server serves it              | `/__turbobook/`                                                                                                                                                                                                                                                                                                                          |
| The static build                            | `vite build --mode turbobook`, into `turbobook-static/`                                                                                                                                                                                                                                                                                  |
| In a page                                   | classes `turbobook-…`, `window.__turbobook…`, the story's root `#turbobook-root`, storage keys `turbobook:…`, the mark of a message `turbobook: 2`                                                                                                                                                                                       |
| A virtual module                            | `virtual:turbobook/…`                                                                                                                                                                                                                                                                                                                    |

What keeps Storybook's name, because it is Storybook's: the packages `@storybook/icons`, `@storybook/react` and `storybook`, everything in `real/` (the real Storybook over the same story files, with its own `real/.storybook/`), the names a story file shares with it (`*.stories.tsx`, CSF, `parameters.a11y`), and the example components in `host/src/stories` that come from Storybook's own template. `tools/results/` and `shots/` are records of what was measured and keep the names of their day.

## What a URL carries

**The path says which document. The query is that document's input, and every parameter has exactly one reader.**

- A path comes from a list a build knows: the stories, the docs pages, the pages without a parameter. So a static build writes one file per path, and only those, and `404.html` for every other address.
- A parameter of the query belongs to whoever acts on it, and a change of it reaches only that reader. In the manager's URL: `panel` is the story's page (which panel is open; the first one when it is not said, and then it is never written), `args` and `globals` the session's, `tags` and `status` the sidebar's. In a story page's URL: `args` and `globals` are the story's.
- A dev server renders the page for the whole URL. A file server cannot read a query, so a static page is final on its first paint for its path, and applies its query when it has come to life.

So something new that a URL should say is a path only when it is another document, with a list a build can write. Anything else is a parameter of the one that reads it. Make the URLs with `managerHref` and `storyPageUrl` of `contracts.ts`.

## Commands

```sh
pnpm install --frozen-lockfile   # also installs Node 26
pnpm typecheck                   # no JavaScript file, and every TypeScript file in one program (tsconfig.json), by tsrs
pnpm test                        # the unit tests, on Vitest
pnpm test:stories                # every story that is a test, on Vitest in Chrome; on Linux also against its picture
pnpm dev                         # http://localhost:6700/__turbobook/ (PORT for another port)
pnpm build                       # the static build, into host/turbobook-static. It runs every story through Vitest, and fails when one fails
pnpm serve                       # serves it on http://localhost:6701/ (STATIC_PORT)
pnpm check                       # the type check, then the checks against the dev server
pnpm check:static                # and against the static build
pnpm compare                     # screens of the real Storybook next to Turbobook's
pnpm fix                         # formats every file, with Oxfmt (oxfmt.config.ts)
pnpm lint                        # fails on a file that is not formatted, and on what Oxlint finds (oxlint.config.ts)
```

`pnpm node tools/dev.ts` and `pnpm node tools/static.ts` start the same two servers detached from the shell, restart what this checkout already runs, return once the server listens, and refuse a port another process holds.

## The documents

- `README.md` is the one explanation of the architecture, for someone who knows Storybook and not this project: what Turbobook is, how fast it is, how it is put together, how it differs from Storybook, and what is decided, built and open. A pull request that changes any of that changes the README in the same pull request. Its numbers come from `tools/results/readme/`, and its diagrams are drawn by `pnpm node docs/diagrams/draw.ts` from the data in `docs/diagrams/diagrams.ts`: change the data, draw again, commit both.
- `docs/development.md` is the manual: run it, what is where, check it, compare it with the real Storybook, measure it.
- `docs/reference.md` is how each part works in detail. Whoever builds a part keeps its section.
- `docs/history/` holds the design document and the first report. They are kept for their reasons and numbers, and are not kept up to date.

## A check or a tool

A script in `tools/` is a `.ts` file that Node 26 runs as it is: `pnpm node tools/<script>.ts`. There is no build step and no flag. Node only takes the types out, and does not check them: `pnpm typecheck` does. So a type is imported with `import type`, there is no `enum`, `namespace` or parameter property (the type check says so for both), and an import names its file with `.ts` (the type check does not say so: Node does, when the script runs).

- **It is typed by what it checks**, so a contract that changes breaks the check when it is compiled, not when it runs. Make a URL with the functions of `contracts.ts` (`storyPageUrl`, `managerHref`), not by hand: a check that did left out a slash, and printed the 404 that followed on every run. What a story page says is a `Heard` of `tools/heard.ts` (the contract's `Up`), and `valuesOf(messages, reports.render)` gives the facts of one kind as their definition types them. Name a kind by its definition (`reports.steps.kind`) where the script can: a kind written out (`'core/steps'`) is a string to the compiler, and a rename of it is not an error. An answer of the API is given the type its endpoint returns (`Row`, `Declared`, `ReturnType<typeof controlsOf>`). What the manager puts on `window` for the checks is declared where it is set (`manager/client.tsx`).
- **A function handed to `page.evaluate` runs in the page**, as its text. It type-checks with everything of the script in reach and can use none of it: no import, no variable from outside. Hand it what it needs as its argument.
- **What a script keeps on a page** (`window.__seen`) it declares for itself, at its top: `declare const window: Window & typeof globalThis & { __seen: string[] }`. Not `declare global`: the tools and the product are one program, and the product should not see it.
- No `any`. The one exception is `Notes`, what the eleven browser checks of `pnpm check` print and read back: they become Playwright Test specs (SB-2685), which replaces their own reporting. What passes through it is not typed any more, so do not use it in a new script.

## What a builder owns

Its piece, end to end: the solution, the build, a draft pull request against `main`, a review, the merge, and a green `main` afterwards.

- Before merging, `pnpm check` and `pnpm check:static` pass, by hand: CI runs the format check, the type check, the unit tests and the static build (the next section), and not yet these checks in a browser. The type check is also what keeps JavaScript out.
- Before merging, the whole diff and the pull request description are reviewed by one fresh subagent on Fable at high effort, given the diff and the goal, not the builder's conclusions.
- Builders merge into `main` themselves, as the next section says, and rebase with care for each other's work.
- The product owner looks at two servers that run from the main checkout: dev on `http://localhost:6700/__turbobook/` and the static build on `http://localhost:6701/`. After a merge the builder brings them to the new `main`: `git pull --ff-only origin main`, `pnpm install --frozen-lockfile`, `pnpm node tools/dev.ts`, `pnpm build`, `pnpm node tools/static.ts`. For its own work a builder picks other ports and leaves 6700, 6701 and 6740 alone.
- Screenshots of every new or changed screen, in the pull request and in the final report as absolute file paths, kept outside the worktree.
- Commit messages end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Pull request descriptions end with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

## How a pull request reaches `main`

Nothing reaches `main` without a pull request and a green `check`. That holds for everyone, the product owner included (the ruleset `main` on GitHub). Nobody pushes to `main`.

- **The job `check`** of `.github/workflows/ci.yml` is `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:stories`, on a Linux machine of its own with Chrome, in about two minutes. It runs on every push to a pull request, a draft too, and on `main` after every merge. Run the four yourself before you push (on a Mac `pnpm test:stories` does not look at pictures).
- **It checks your branch merged with `main`**, not your branch alone, and it runs when you push. So a pull request shows `check` as waiting, without end, when it was opened before 4 December 2026 and has not been pushed to since, or when it conflicts with `main` (GitHub then has nothing to run): merge `main` and push.
- **`pnpm lint` is the job's first step**: it fails on a file that Oxfmt would write differently, and names it, and on what Oxlint finds (`oxlint.config.ts`: type-aware, on tsrs, a warning fails too). `pnpm fix` formats; a finding of Oxlint is fixed at its cause, or its rule is switched off in the config with the reason, not disabled on a line. Run it before you push.
- **To merge**: `gh pr ready <number>`, then `gh pr merge <number> --squash --auto`. GitHub merges when `check` is green and deletes the branch. Squash is the only way in: one pull request is one commit on `main`.
- A pull request need not be up to date with `main` to merge. So `main` can break although every pull request was green, and that is why **the builder that merged stays until the run of CI on `main` that holds its merge is green**: `gh run list --branch main --workflow CI`. Runs on `main` go one after another, and when merges come fast one run can stand for several of them.
- **A red `main` is the first job of the builder whose merge made it red**: fix it forward or revert, through a pull request like any other. `check` red on your pull request and also red on `main` is `main`'s problem: do not fix it in your branch. Wait until `main` is green, then merge `main` and push: running the old run again checks the old `main` again.
- **A unit test** is a `*.test.ts` under `packages/` and imports `test` from `vitest`. A test that still imports it from `node:test` fails with "No test suite found": change the import (`t.after` is `onTestFinished`, `after` is `afterAll`).
- **A story is a test**, a Vitest test that calls the story's own run, and the static build runs every one. It fails when a story fails, when one does not run to its end within thirty seconds, when one reports an error (an accessibility finding in a story that says `a11y: { test: 'error' }`), or when nothing can run them, and it names the story and says why. A story that does one of those on purpose says so with Storybook's own tag: `tags: ['!test']`. The build is written whole all the same, so a failed `pnpm build` leaves a folder that can be served.
- **A story has a picture**, kept next to its file in `__screenshots__` and made on CI's Linux, which `check` compares it with. A new or changed story needs a new picture, or `check` goes red: put the label `pictures` on the pull request, and CI makes them and commits them to the branch, and removes the pictures of stories that are gone. That commit starts no CI run of its own: push again after it. A story that cannot have a stable picture is tagged `!screenshot`.

## The demo

`https://turbobook.vercel.app` is public and is the static build of the repository's one Turbobook. The second job of the workflow, `deploy`, uploads the very files `check` built to the Vercel project `turbobook`, which is not connected to Git and builds nothing itself.

- **Every pull request gets a preview** of its own build, linked on the pull request as its deployment. It is behind the product owner's Vercel login.
- **Every push to `main` deploys** `https://turbobook.vercel.app`, the one Turbobook of the repository.
- `deploy` is not required for a merge. When it is red (Vercel is down, the token has expired), say so to the product owner and do not wait for it.

## The packages

The third job, `packages`, publishes every commit on pkg.pr.new and then installs it in a project outside the repository (`docs/development.md`, "Install it in another project"). It is not required for a merge either. A red one is the builder's to look at: the packages of that commit do not work, or a dependency has a new version that breaks them, because that project installs without a lockfile, as a new one does.

## A branch from before the format

`main` is formatted by Oxfmt (`pnpm fix`, by `oxfmt.config.ts`), in a commit of its own that is exactly what `pnpm fix` wrote and nothing else. A branch that started before it follows with one command, from a clean working tree:

```sh
git fetch origin && git show origin/main:tools/follow-format.ts > /tmp/follow-format.ts && pnpm node /tmp/follow-format.ts
```

It merges what `main` was just before the format, runs `pnpm fix` on the branch, and merges the format commit keeping the branch's side, which is that same formatter run on more files. Then it merges the rest of `main` and installs. So a line that only changed its form does not conflict, and a conflict it stops on is a real one: resolve it, commit, run it again. A later format (a new version of Oxfmt formats differently) is followed by the same command: a commit on `main` whose title starts with "Format the repository with Oxfmt" is one, and it is nothing but what `pnpm fix` wrote on the commit before it: a new version of Oxfmt, or a change to its config, lands in a pull request of its own before it. When a format commit holds more, the command says so and stops before it merges it.

## A branch with scripts from before TypeScript only

`main` renamed every `tools/*.mjs` to `.ts` and typed it (SB-2689). Such a branch follows in four steps:

1. Before merging `main`, when `pnpm check:static` has run on the branch: `git checkout -- shots/film-static`. `main` no longer tracks those pictures, which that check writes on every run, and git refuses to merge over changed ones. A branch that committed changes to them takes `main`'s side in the merge: `git rm -r shots/film-static`.
2. Merge `main`. (A branch from before the rename too does that with the command of the next section.) A script the branch changed: git follows the rename, so its changes arrive in the `.ts` file. In a conflict, `main`'s side is the same code with types: keep what the branch's side does, with the types of `main`'s. For the long `check` lines of `package.json`, take `main`'s line and add the branch's own script to it.
3. A script the branch added: `git mv tools/<script>.mjs tools/<script>.ts`, and change `.mjs` to `.ts` where it is named (`package.json`, the README, its own usage line).
4. `pnpm typecheck`, and type what it reports as the section above says. A check that turns out unable to fail (a comparison the types say is always false, a promise that is not awaited) is a finding: repair it and say so in the report.

## A branch from before the rename

A branch that started before `main` was renamed to Turbobook follows with one command, from a clean working tree:

```sh
git fetch origin && git show origin/main:tools/rename.ts > /tmp/rename.ts && node /tmp/rename.ts --follow
```

It merges `main` in three steps and installs, which also puts the lockfile right. In the middle step it renames the branch by the same program that renamed `main`, files the branch added included, so a line that only changed its name does not conflict. A conflict it stops on is a real one: resolve it, commit, run it again.

The program knows the names `main` had. A name the branch made up itself (a script called `storybook`, a sentence where "Storybook" means this project) stays, and is the branch's to change by hand. When no such branch is left, `tools/rename.ts` and this section go.

## Where things are

- One Turbobook for the repository: `host/` is the project, and it shows the stories of the packages too (the shadcn/ui components, the manager's own parts, the panels of the addons) before its own examples and fixtures. A new component of the manager gets a story next to it, made with `packages/turbobook/.turbobook/preview.tsx`. `docs/development.md` says how.
- Two example apps run under the same checks: `examples/vue` (Vue) and `examples/react-18` (the host's stories on React 18). A check runs against one with `PROJECT=examples/vue PORT=<port> pnpm check`, after `PROJECT=examples/vue PORT=<port> pnpm node tools/dev.ts`; CI builds both, strict. A third, `examples/tanstack-cloudflare`, has stories that are pages of a whole app: CI runs them (`pnpm test:app`), and `tools/app-check.ts` is their check on a dev server.
- The public demo, `https://turbobook.vercel.app`, is the static build of `main`, deployed by CI after every merge.
- The real Storybook, to compare against: a static build at `http://localhost:6740`. Its source is the monorepo at `/Users/kasperpeulen/.t3/worktrees/storybook/t3-ea514331-11956236b9909aad` (read only).
- Playwright is installed in that monorepo; launch with `channel: 'chrome'`. Wait for `load`, not `networkidle`, against the dev server.
- Several builders running browsers at once make each other's checks time out and their measurements noisy.

## Report

The pull request and the merge commit, what is there and what is not, screenshots, what the builder decided itself and why, what it found fragile, and what the next builder should know. Plain words, short. The reader relays it to the product owner on a phone.
