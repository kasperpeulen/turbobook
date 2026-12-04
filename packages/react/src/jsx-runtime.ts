// The JSX of a docs page (MDX) in a React project: React's own. The plugin compiles the author's JSX
// against the renderer's package, so this is where it comes from. By name, not `export *`: React is
// CommonJS, and Vite gives the names of such a module to an import that names them.
export { Fragment, jsx, jsxs } from 'react/jsx-runtime';
