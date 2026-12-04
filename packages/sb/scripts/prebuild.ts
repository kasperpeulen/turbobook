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
const routes = ['root', 'story', 'about', 'shortcuts'];
// `.mjs`, so that no transform of the host app treats these files as its own source (see the plugin).
const output = { entryFileNames: '[name].mjs', chunkFileNames: 'chunks/[name]-[hash].mjs', assetFileNames: 'assets/[name][extname]' };
// One chunk per kind of dependency. It keeps React, the router and the UI library cacheable on their own,
// and it is what makes "how much of the JavaScript is React" a question a file size can answer.
const groups = [
  { name: 'react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 3 },
  { name: 'router', test: /[\\/]node_modules[\\/](react-router|cookie|set-cookie-parser)[\\/]/, priority: 2 },
  { name: 'ui', test: /[\\/]node_modules[\\/]/, priority: 1 },
];

await build({
  configFile: false,
  root,
  // Relative, so the stylesheet finds its fonts wherever the files end up being served.
  base: './',
  logLevel: 'warn',
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [
    tailwindcss(),
    !!process.env.SB_ANALYZE && {
      name: 'analyze',
      generateBundle(_options: unknown, bundle: Record<string, any>) {
        // What each package contributes to each chunk, before minification.
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'chunk') continue;
          const byPackage: Record<string, number> = {};
          for (const [id, module] of Object.entries<any>(chunk.modules)) {
            const name = /node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+)/.exec(id)?.[1] ?? 'storybook';
            byPackage[name] = (byPackage[name] ?? 0) + module.renderedLength;
          }
          console.log(chunk.fileName, JSON.stringify(Object.fromEntries(Object.entries(byPackage).sort((a, b) => b[1] - a[1]))));
        }
      },
    },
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
      },
      output: { ...output, codeSplitting: { groups } },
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
          ['root', 'root.loader', 'home.loader', 'story', 'story.loader', 'story-index.loader', 'about', 'shortcuts'].map((name) => [`routes/${name}`, src(`routes/${name}${name.includes('.') ? '.ts' : '.tsx'}`)]),
        ),
      },
      output,
    },
  },
});
console.log('prebuilt the manager core into packages/sb/dist');
