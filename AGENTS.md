# Context for builders

Every builder reads this first. This file is the source: change it here, in a pull request, when a rule or a name changes.

## What this is

Turbobook is a prototype that rebuilds Storybook from scratch, to learn what its ideal architecture is, and above all how fast Storybook could be when built today with the latest best practices. The product owner is a core Storybook maintainer. Nobody uses this yet. Repository: `kasperpeulen/turbobook` on GitHub (public), default branch `main`. The main checkout is `~/code/github/kasperpeulen/turbobook`. Work is tracked in Linear, in issues `SB-…`; the tracking issue is SB-2634.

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

* **TypeScript only. No JavaScript files**, also not for scripts, tools, configs or checks. "And please don't use JS / My god / In which age do you live / I ask for the ideal architecture / Node can run TS files for a long time". The `.mjs` tools and the one `.js` file that are still here are being converted (SB-2689): add none.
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
pnpm typecheck
pnpm test                        # the unit tests, on Vitest
pnpm dev                         # http://localhost:6700/__turbobook/ (PORT for another port)
pnpm build                       # the static build, into host/turbobook-static. It runs every story, and fails when one fails
pnpm serve                       # serves it on http://localhost:6701/ (STATIC_PORT)
pnpm check                       # the checks against the dev server
pnpm check:static                # and against the static build
pnpm compare                     # screens of the real Storybook next to Turbobook's
```

`tools/dev.sh` and `tools/static.sh` start the same two servers detached from the shell, and restart what already runs.

## What a builder owns

Its piece, end to end: the solution, the build, a draft pull request against `main`, a review, the merge, and a green `main` afterwards.

* Before merging, the whole diff and the pull request description are reviewed by one fresh subagent on Fable at high effort, given the diff and the goal, not the builder's conclusions.
* Builders merge into `main` themselves, as the next section says, and rebase with care for each other's work.
* The product owner looks at two servers that run from the main checkout: dev on `http://localhost:6700/__turbobook/` and the static build on `http://localhost:6701/`. After a merge the builder brings them to the new `main`: `git pull --ff-only origin main`, `pnpm install --frozen-lockfile`, `tools/dev.sh`, `pnpm build`, `tools/static.sh`. For its own work a builder picks other ports and leaves 6700, 6701 and 6740 alone.
* Screenshots of every new or changed screen, in the pull request and in the final report as absolute file paths, kept outside the worktree.
* Commit messages end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Pull request descriptions end with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

## How a pull request reaches `main`

Nothing reaches `main` without a pull request and a green `check`. That holds for everyone, the product owner included (the ruleset `main` on GitHub). Nobody pushes to `main`.

* **`check`** is the first job of `.github/workflows/ci.yml`: `pnpm typecheck`, `pnpm test`, `pnpm build`, on a machine of its own with Chrome. It runs on every push to a pull request, a draft too, and on `main` after every merge. Run the three yourself before you push. The browser checks (`pnpm check`, `pnpm check:static`) are not in it yet: run the ones your piece touches by hand.
* **To merge**: `gh pr ready <number>`, then `gh pr merge <number> --squash --auto`. GitHub merges when `check` is green and deletes the branch. Squash is the only way in: one pull request is one commit on `main`.
* A pull request need not be up to date with `main` to merge. So `main` can break although every pull request was green, and that is why **the builder that merged stays until the run of CI on `main` that holds its merge is green**: `gh run list --branch main --workflow CI`. Runs on `main` go one after another, and when merges come fast one run can stand for several of them.
* **A red `main` is the first job of the builder whose merge made it red**: fix it forward or revert, through a pull request like any other. `check` red on your pull request and also red on `main` is `main`'s problem: wait for it, do not fix it in your branch.
* **A unit test** is a `*.test.ts` under `packages/` and imports `test` from `vitest`. A test that still imports it from `node:test` fails with "No test suite found": change the import (`t.after` is `onTestFinished`, `after` is `afterAll`).
* **A story is a test**: the static build is strict (`strict: true` in `host/vite.config.ts`), so it fails when a story fails, when one does not run, or when no browser starts, and it names the story. A story that fails on purpose says so with Storybook's own tag: `tags: ['!test']`.

## The demo

`https://turbobook.vercel.app` is public and is the static build of the repository's one Turbobook. The second job of the workflow, `deploy`, uploads the very files `check` built to the Vercel project `turbobook`, which is not connected to Git and builds nothing itself.

* **Every pull request gets a preview** of its own build, linked on the pull request as its deployment. It is behind the product owner's Vercel login.
* **`main` does not deploy yet.** Its build is only the example stories until the one Turbobook of everything is on `main` (pull request 19), and the demo must never go back to showing only those. Until then that builder deploys by hand. The pull request that makes `main`'s build the demo changes one line of the `deploy` job, as the comment above that line says.
* `deploy` is not required for a merge. When it is red (Vercel is down, the token has expired), say so to the product owner and do not wait for it.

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
