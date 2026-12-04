# Context for builders

Every builder reads this first. This file is the source: change it here, in a pull request, when a rule or a name changes.

## What this is

Turbobook is a prototype that rebuilds Storybook from scratch, to learn what its ideal architecture is, and above all how fast Storybook could be when built today with the latest best practices. The product owner is a core Storybook maintainer. Nobody uses this yet. Repository: `kasperpeulen/turbobook` on GitHub (private), default branch `main`. The main checkout is `~/code/github/kasperpeulen/turbobook`. Work is tracked in Linear, in issues `SB-…`; the tracking issue is SB-2634.

Three runtimes: the server (a Vite plugin in the user's app), the manager (its own React 19 app, server-rendered, linked as one graph by the plugin) and the story page (an iframe with the user's React). Page state is a URL. The manager talks to a story page by navigating its frame; the page answers with messages. A story run produces reports: facts and streams.

## What the product owner wants, in his words

* "stop niet totdat alle basale features in het prototype zitten" (do not stop until all basic features are in the prototype)
* "gebruik shadcn base ui voor de ui / Probeer dicht bij de echte ui te blijven van storybook en het er goed uitziet" (shadcn/ui on Base UI; stay close to the real Storybook UI and make it look good)
* "btw about the UI / if you don't have to be completely anal / especially for stuff that doesn't really look good anyway" (it should read as Storybook's; it need not match to the pixel)
* "ik wil het vooral het zo elegant mogelijk" (as elegant as possible: fewer concepts, fewer special cases, fewer moving parts)
* "architectuur moet echt goed doordacht zijn / geen slop" (really well thought through, no slop)
* "vergeet niet dat we modern best practices gebruiken hier / de ideale moderne architectuur" (build what someone starting today would build; check current docs before reaching for a pattern from memory; prefer what the platform and the libraries give over a mechanism of our own)
* "backward compatibilieit niet / we willen vooral leren wat de ideale archietectuur is" (backward compatibility does not count)
* "Ik hou niet van schillen met waterfalls" (for a URL the server returns the complete page; no skeletons or spinners for anything visible on load, no layout shift after first paint). Whether this bends for what only a run of a story can tell is an open question: see question 1 on the tracking issue.
* "waarom hebben we twee manieren om stories uit te voeren? Dat lijkt me een beetje gekig" (one way to run stories)
* "A klinkt als een eigen framework" (established libraries used as libraries, not a framework of ours)
* CSF4 only. Vite only.

His taste: simple systems, software that feels obvious, YAGNI.

## Rules of the repository, set on 4 December 2026

* **TypeScript only. No JavaScript files**, also not for scripts, tools, configs or checks. "And please don't use JS / My god / In which age do you live / I ask for the ideal architecture / Node can run TS files for a long time". `pnpm typecheck` fails on a JavaScript file, tracked or new (`tools/no-javascript.ts`). What a build writes is in `.gitignore` and does not count.
* **Node 26.** It is declared in one place, `devEngines.runtime` in the root `package.json`. `pnpm install` downloads that Node into `node_modules` and pins its exact version in the lockfile, so no version manager is needed: the Node of your shell only has to run pnpm. Everything started through pnpm runs on Node 26: `pnpm dev`, `pnpm test`, and `pnpm node tools/<script>` for a tool by hand. A bare `node` is the Node of your shell, so do not start a tool that way.
* **The name is Turbobook**, everywhere, also inside the code, and never shorter: no `sb`, no `tb`. "Storybook" means the real Storybook, the product this is compared against.
* **How it is built matters more than that it is built.** "Het gaat niet alleen om dat je het bouwt, het gaat erom vooral om hoe je het bouwt." A piece that sets architecture starts from a design weighed against prior art, with current documentation read, and gets a second opinion on the design, not only a code review of the diff.
* All agents on Fable 5.2 at high effort. No Opus.

## The names

| What | Name |
| -- | -- |
| The core package | `turbobook`, in `packages/turbobook`. It is imported as `turbobook/vite`, `turbobook/manager`, `turbobook/server`, `turbobook/preview`, `turbobook/react`, `turbobook/test` and `turbobook/contracts` |
| An addon package | `turbobook-addon-<name>`, in `packages/addon-<name>` |
| The plugin, in a project's `vite.config.ts` | `turbobook()` from `turbobook/vite`, with `TurbobookOptions` |
| A project's own folder | `.turbobook/`, with `preview.tsx` and `manager.tsx` |
| Where the dev server serves it | `/__turbobook/` |
| The static build | `vite build --mode turbobook`, into `turbobook-static/` |
| In a page | classes `turbobook-…`, `window.__turbobook…`, the story's root `#turbobook-root`, storage keys `turbobook:…`, the mark of a message `turbobook: 2` |
| A virtual module | `virtual:turbobook/…` |

What keeps Storybook's name, because it is Storybook's: the packages `@storybook/icons`, `@storybook/react` and `storybook`, everything in `real/` (the real Storybook over the same story files, with its own `real/.storybook/`), the names a story file shares with it (`*.stories.tsx`, CSF, `parameters.a11y`), and the example components in `host/src/stories` that come from Storybook's own template. `tools/results/` and `shots/` are records of what was measured and keep the names of their day.

## Commands

```sh
pnpm install --frozen-lockfile   # also installs Node 26
pnpm typecheck                   # no JavaScript file, and the core, the addons and tools/ in one program
pnpm test                        # the unit tests, node --test
pnpm dev                         # http://localhost:6700/__turbobook/ (PORT for another port)
pnpm build                       # the static build, into host/turbobook-static
pnpm serve                       # serves it on http://localhost:6701/ (STATIC_PORT)
pnpm check                       # the type check, then the checks against the dev server
pnpm check:static                # and against the static build
pnpm compare                     # screens of the real Storybook next to Turbobook's
```

`tools/dev.sh` and `tools/static.sh` start the same two servers detached from the shell, and restart what already runs.

## The documents

* `README.md` is the one explanation of the architecture, for someone who knows Storybook and not this project: what Turbobook is, how fast it is, how it is put together, how it differs from Storybook, and what is decided, built and open. A pull request that changes any of that changes the README in the same pull request. Its numbers come from `tools/results/readme/`, and its diagrams are drawn by `pnpm node docs/diagrams/draw.ts` from the data in `docs/diagrams/diagrams.ts`: change the data, draw again, commit both.
* `docs/development.md` is the manual: run it, what is where, check it, compare it with the real Storybook, measure it.
* `docs/reference.md` is how each part works in detail. Whoever builds a part keeps its section.
* `docs/history/` holds the design document and the first report. They are kept for their reasons and numbers, and are not kept up to date.

## A check or a tool

A script in `tools/` is a `.ts` file that Node 26 runs as it is: `pnpm node tools/<script>.ts`. There is no build step and no flag. Node only takes the types out, and does not check them: `pnpm typecheck` does. So a type is imported with `import type`, there is no `enum`, `namespace` or parameter property (the type check says so for both), and an import names its file with `.ts` (the type check does not say so: Node does, when the script runs).

* **It is typed by what it checks**, so a contract that changes breaks the check when it is compiled, not when it runs. Make a URL with the functions of `contracts.ts` (`storyPageUrl`, `managerHref`), not by hand: a check that did left out a slash, and printed the 404 that followed on every run. What a story page says is a `Heard` of `tools/heard.ts` (the contract's `Up`), and `valuesOf(messages, reports.render)` gives the facts of one kind as their definition types them. Name a kind by its definition (`reports.steps.kind`) where the script can: a kind written out (`'core/steps'`) is a string to the compiler, and a rename of it is not an error. An answer of the API is given the type its endpoint returns (`Row`, `Declared`, `ReturnType<typeof controlsOf>`). What the manager puts on `window` for the checks is declared where it is set (`manager/client.tsx`).
* **A function handed to `page.evaluate` runs in the page**, as its text. It type-checks with everything of the script in reach and can use none of it: no import, no variable from outside. Hand it what it needs as its argument.
* **What a script keeps on a page** (`window.__seen`) it declares for itself, at its top: `declare const window: Window & typeof globalThis & { __seen: string[] }`. Not `declare global`: the tools and the product are one program, and the product should not see it.
* No `any`. The one exception is `Notes`, what the eleven browser checks of `pnpm check` print and read back: they become Playwright Test specs (SB-2685), which replaces their own reporting. What passes through it is not typed any more, so do not use it in a new script.

## What a builder owns

Its piece, end to end: the solution, the build, a draft pull request against `main`, a review, the merge, and the check afterwards that `main` still works.

* Before merging, `pnpm typecheck`, `pnpm test`, `pnpm check` and `pnpm check:static` pass. Nothing else runs them: there is no CI yet. The type check is also what keeps JavaScript out.
* Before merging, the whole diff and the pull request description are reviewed by one fresh subagent on Fable at high effort, given the diff and the goal, not the builder's conclusions.
* Builders merge into `main` themselves and rebase with care for each other's work. After merging: from a clean `main`, install, the dev server and the static build work.
* The product owner looks at two servers that run from the main checkout: dev on `http://localhost:6700/__turbobook/` and the static build on `http://localhost:6701/`. After a merge the builder brings them to the new `main`: `git pull --ff-only origin main`, `pnpm install --frozen-lockfile`, `tools/dev.sh`, `pnpm build`, `tools/static.sh`. For its own work a builder picks other ports and leaves 6700, 6701 and 6740 alone.
* Screenshots of every new or changed screen, in the pull request and in the final report as absolute file paths, kept outside the worktree.
* Commit messages end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Pull request descriptions end with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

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

* The real Storybook, to compare against: a static build at `http://localhost:6740`. Its source is the monorepo at `/Users/kasperpeulen/.t3/worktrees/storybook/t3-ea514331-11956236b9909aad` (read only).
* Playwright is installed in that monorepo; launch with `channel: 'chrome'`. Wait for `load`, not `networkidle`, against the dev server.
* Several builders running browsers at once make each other's checks time out and their measurements noisy.

## Report

The pull request and the merge commit, what is there and what is not, screenshots, what the builder decided itself and why, what it found fragile, and what the next builder should know. Plain words, short. The reader relays it to the product owner on a phone.
