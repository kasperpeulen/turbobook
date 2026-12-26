import { defineConfig } from 'oxlint';

export default defineConfig({
  plugins: ['typescript', 'unicorn', 'oxc', 'react'],
  options: { typeAware: true, denyWarnings: true },
  rules: {
    'react/rules-of-hooks': 'error',
    // An API a library has deprecated is a change waiting to happen; not on by default.
    'typescript/no-deprecated': 'error',
    // `_` names an argument that is there for its place, as the rule's own message suggests.
    'eslint/no-unused-vars': [
      'error',
      // And a name taken out of an object to leave the rest (`const { status, ...story } = …`).
      { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
    ],
    // `() => void x++` makes an arrow return undefined on purpose: a loader, a cleanup and a
    // Promise<void> are typed by it, and taking the `void` away breaks the type check.
    'typescript/no-meaningless-void-operator': 'off',
    // Nothing of ours reads `this` outside a Vite plugin's hooks and one error boundary. What the rule
    // finds is a native method kept to be put back or wrapped (`history.replaceState`), read as text
    // to see whether it is native (`Storage.prototype.setItem`), or a function written as a method.
    'typescript/unbound-method': 'off',
    // A control character in a regex is a slip the rule is for. The one there is, is on purpose: it
    // takes a terminal's colour codes out of an assertion's message (`preview/run.ts`, `plain`).
    'eslint/no-control-regex': 'off',
  },
  overrides: [
    {
      // The page of a docs file is its doc comment, which names what the file imports (`{@link
      // ThreadStories.ReadOnly}`). TypeScript counts that as a use, and Oxlint does not.
      files: ['**/*.docs.{ts,tsx}'],
      rules: { 'eslint/no-unused-vars': 'off' },
    },
  ],
});
