// The blocks of a docs page: what an MDX file imports from `turbobook/blocks`.
//
// This module is never run. A block is not the author's code: the split hands it to the manager as
// its name and its props (`DocsPart`), the endpoint makes of that what the block shows (`api.ts`),
// and the page draws it (`docs.tsx`). So this file is for the author's editor, and for a reader:
// it says which blocks there are and what each takes.
//
// A prop is data: a literal, or something the MDX file imports. `of` names a story
// (`ButtonStories.Primary`), a story file whole (`ButtonStories`) or a component (`Button`).

/** A story file, imported whole: `import * as ButtonStories from './Button.stories'`. */
type Stories = Record<string, unknown>;
/** One story of it: `ButtonStories.Primary`. */
type Story = object;
type Block<Props = {}> = (props: Props) => null;
/** What a block holds, between its tags: text. */
type Text = { children?: string };

/** Says what the page is. `of`: the docs page of those stories' component, under it in the sidebar. `title`: a page of its own. Neither: a page named after its file. */
export declare const Meta: Block<{ of?: Stories; title?: string }>;
/** The name of the page, as its heading, or the text it holds. */
export declare const Title: Block<Text>;
/** The text it holds, or what the meta of the page's component says under its title (`parameters: { docs: { subtitle } }`). `of`: the meta of another story file. */
export declare const Subtitle: Block<Text & { of?: Stories }>;
/** What the component's doc comment says, or with `of` that of a story or of another component. */
export declare const Description: Block<{ of?: Stories | Story | object }>;
/**
 * Markdown it holds: a string (`{\`# Hello\`}`), or a file the page imports as text
 * (`import readme from './README.md?raw'`, then `<Markdown>{readme}</Markdown>`).
 */
export declare const Markdown: Block<{ children: string }>;
/** The first story of the page's component, in a canvas with its toolbar. */
export declare const Primary: Block;
/** A story in a canvas: its frame and its code. `sourceState`: `shown` opens the code, `none` leaves it out. `withToolbar`: reload, zoom, and a link to the story's own page, above it. */
export declare const Canvas: Block<{
  of: Story;
  sourceState?: 'hidden' | 'shown' | 'none';
  withToolbar?: boolean;
}>;
/** A story, and nothing around it. */
export declare const Story: Block<{ of: Story }>;
/** A story as it is written, or any code, in `language` (`tsx` when it says none). */
export declare const Source: Block<{ of?: Story; code?: string; language?: string }>;
/** The controls of a story, which change that story wherever the page shows it. Without `of`: of the first story of the page's component. */
export declare const Controls: Block<{ of?: Story }>;
/** The props of a component, as a table. Without `of`: of the page's component. */
export declare const ArgTypes: Block<{ of?: Stories | Story | object }>;
/** Every story of the page's component, each under its name. */
export declare const Stories: Block<{ title?: string; includePrimary?: boolean }>;
