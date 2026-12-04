<!-- title: Introduction -->

# Introduction

This page is written by hand, as **markdown**. Storybook reads it as *data* on the server and renders it with its own components, so nothing in this file is ever executed.

It can show any story of the project. Each one is the story's own page in a frame:

<Story id="example-button--primary" />

And it can show the props of a component, taken from its TypeScript types:

<Props of="example-button" />

## What it supports

- Headings, paragraphs and lists
- `inline code`, **bold**, *italic* and [links](https://storybook.js.org)
- Code blocks, stories and props tables

```tsx
export const Primary = meta.story({
  args: { primary: true, label: 'Button' },
});
```
