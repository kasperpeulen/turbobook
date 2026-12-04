// The publish-time build of the manager core. It runs at Storybook's release, never on the user's
// machine. Output: ES modules for the browser, with React and the router inside, and ES modules for
// Node with React left external so the core and the addons share one copy there too.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { build } from 'vite';

process.env.NODE_ENV = 'production';
const root = path.join(import.meta.dirname, '..');
const require = createRequire(path.join(root, 'package.json'));
const src = (file: string) => path.join(root, 'src/manager', file);
rmSync(path.join(root, 'dist'), { recursive: true, force: true });

// React ships CommonJS. Each entry point becomes an ES module with named exports, so the core and
// every addon import the same instance without the user's dependency optimizer.
const facadeDir = path.join(root, 'node_modules/.facades');
mkdirSync(facadeDir, { recursive: true });
const facades: Record<string, string> = {};
for (const [name, specifier] of Object.entries({ react: 'react', 'react-dom': 'react-dom', 'jsx-runtime': 'react/jsx-runtime' })) {
  const names = Object.keys(require(specifier)).filter((key) => key !== 'default');
  facades[specifier] = path.join(facadeDir, `${name}.js`);
  writeFileSync(facades[specifier], `import m from '${specifier}';\nexport default m;\nexport const { ${names.join(', ')} } = m;\n`);
}
// An addon is compiled by the user's Vite in dev mode, which emits `jsxDEV`. Production React has none.
facades['react/jsx-dev-runtime'] = path.join(facadeDir, 'jsx-dev-runtime.js');
writeFileSync(
  facades['react/jsx-dev-runtime'],
  `import { jsx, Fragment } from 'react/jsx-runtime';\nexport { Fragment };\nexport const jsxDEV = (type, props, key) => jsx(type, props, key);\n`,
);

const routes = ['root', 'story'];
const output = { entryFileNames: '[name].js', chunkFileNames: 'chunks/[name]-[hash].js', assetFileNames: 'assets/[name][extname]' };

await build({
  configFile: false,
  root,
  logLevel: 'warn',
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [
    tailwindcss(),
    {
      name: 'react-to-facade',
      enforce: 'pre',
      resolveId(source, importer) {
        if (source in facades && importer && !importer.startsWith(facadeDir)) return facades[source];
      },
    },
  ],
  build: {
    outDir: 'dist/client',
    target: 'esnext',
    manifest: true,
    modulePreload: false,
    cssCodeSplit: false,
    rolldownOptions: {
      preserveEntrySignatures: 'strict',
      input: {
        client: src('client.tsx'),
        manager: src('api.ts'),
        ...Object.fromEntries(routes.map((route) => [`routes/${route}`, src(`routes/${route}.tsx`)])),
        react: facades.react,
        'react-dom': facades['react-dom'],
        'jsx-runtime': facades['react/jsx-runtime'],
        'jsx-dev-runtime': facades['react/jsx-dev-runtime'],
      },
      output,
    },
  },
});

await build({
  configFile: false,
  root,
  logLevel: 'warn',
  ssr: { noExternal: true, external: ['react', 'react-dom'] },
  build: {
    ssr: true,
    outDir: 'dist/server',
    target: 'node22',
    minify: false,
    rolldownOptions: {
      external: [/^react(-dom)?($|\/)/, /^node:/],
      input: {
        server: src('server.tsx'),
        manager: src('api.ts'),
        ...Object.fromEntries(
          ['root', 'root.loader', 'home.loader', 'story', 'story.loader', 'story-index.loader'].map((name) => [`routes/${name}`, src(`routes/${name}${name.includes('.') ? '.ts' : '.tsx'}`)]),
        ),
      },
      output,
    },
  },
});
console.log('prebuilt the manager core into packages/sb/dist');
