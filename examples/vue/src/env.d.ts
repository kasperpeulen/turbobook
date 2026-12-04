/// <reference types="vite/client" />
// A `.vue` file is read by Vue's tools, not by the TypeScript compiler: for it, a component that takes any props.
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<Record<string, any>, Record<string, any>, any>;
  export default component;
}
