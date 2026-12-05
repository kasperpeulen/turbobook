# Storybook's own UI, as a project of real size

The components and the manager of Storybook, with their 99 story files and 749 stories. It is here
to measure on: what does it cost to know every story's parameters (`parameters.chromatic` and the
rest), as Chromatic needs them before it takes a picture?

## Where it comes from

`core/` and `addons/` are copied from the Storybook monorepo at the tag `v11.1.0-alpha.0`, the
version of `storybook` that is installed here: every story file under `code/core/src/components` and
`code/core/src/manager`, and what those import by a relative path. They keep the monorepo's layout
and are Storybook's (MIT, see `LICENSE`). They are not formatted, linted or type-checked with this
repository: `tsconfig.json` here holds the monorepo's settings.

What was changed:

- The stories are CSF4. 42 files were already; 55 were converted by Storybook's own automigration
  (`storybook automigrate csf-factories`); two it could not convert were done by hand
  (`Tree.stories.tsx`, `syntaxhighlighter.stories.tsx`), and so were three places where one story
  file reads another's meta.
- A story file imports `.turbobook/preview.tsx`. The real Storybook resolves that to its own
  `.storybook/preview.tsx` (`.storybook/main.ts`), as `real/` does for the host's stories. Both are
  a cut of the monorepo's preview file: its parameters and tags, and one theme.
- `.turbobook/storybook-runtime.ts` gives the page Storybook's addons channel, which one story
  file needs when it is imported.

It is not a project of Turbobook's plugin yet: nothing shows these stories in Turbobook. They are
imported, not run.

## Measure

```sh
# Storybook: a static build, then its extract in a browser
pnpm --dir examples/storybook-ui build -o /tmp/storybook-ui-static
pnpm node tools/extract-storybook.ts /tmp/storybook-ui-static

# Turbobook: one module that imports every story file, served by Vite and imported by a browser
CONDITIONS=storybook pnpm node tools/extract.ts examples/storybook-ui 'core/src/**/*.stories.tsx'
```

Both take a last argument, a file to write the parameters to. They agree on every key a story file
or the preview file sets. Storybook's has more: what its core and its addons add.
