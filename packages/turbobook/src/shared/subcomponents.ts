// How a component is put together of others, as its meta says with `subcomponents`: a tree of JSX
// that is read as a pattern, place by place. Elements next to each other are each there once, in
// that order; `<Many>` is there once or more, `<OneOf>` is one of what it holds, `<Optional>` may
// be left out, and a fragment is a group. An element that holds nothing in the tree says nothing
// of what it holds.
//
// It is data here, as the server reads it from the story's file (`plugin/story-index.ts`).

/** An element of the tree. `parts`: what stands between its tags, in order; nothing when the tree does not say. */
export type Subcomponent = {
  is: 'element';
  name: string;
  /** What its tag gives it in the tree, as it is written there: an example, for what must be given. */
  attributes: string;
  /** The text between its tags in the tree, when that is all there is. */
  text?: string;
  parts: Part[];
};
/** `group`: a fragment, what it holds as one. Of `oneOf`, each part is one of the choices. */
export type Part = Subcomponent | { is: 'many' | 'oneOf' | 'optional' | 'group'; parts: Part[] };
