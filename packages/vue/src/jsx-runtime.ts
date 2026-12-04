// The JSX of a docs page (MDX) in a Vue project. The plugin compiles the author's JSX against the
// renderer's package, so this is where it comes from. It is Vue's own (`vue/jsx-runtime`), with one
// difference: what is written inside a component is its default slot, as a template has it, where
// Vue's runtime would hand a component its children as an array. Slots written as Vue's JSX writes
// them stay that: an object of slots (`{{ header: () => … }}`), or a function as the default slot.
import { Fragment, h, isVNode, type Component } from 'vue';

const isSlots = (children: unknown) =>
  typeof children === 'object' &&
  children !== null &&
  !Array.isArray(children) &&
  !isVNode(children);

export { Fragment };

export function jsx(
  type: string | Component | typeof Fragment,
  { children, ...props }: Record<string, unknown>,
  key?: string,
) {
  if (key !== undefined) props.key = key;
  if (typeof type === 'string' || type === Fragment || children === undefined)
    return h(type as string, props, children as never);
  if (isSlots(children)) return h(type as Component, props, children as never);
  return h(type as Component, props, {
    default: typeof children === 'function' ? (children as () => unknown) : () => children,
  });
}

export { jsx as jsxs };
