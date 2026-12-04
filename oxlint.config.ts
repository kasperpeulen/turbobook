import { defineConfig } from 'oxlint';

export default defineConfig({
  plugins: ['typescript', 'unicorn', 'oxc', 'react'],
  options: { typeAware: true, denyWarnings: true },
  rules: {
    'react/rules-of-hooks': 'error',
    'typescript/no-deprecated': 'error',
  },
});
