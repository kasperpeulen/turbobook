// Generates a copy of the host whose preview file has many modules behind it, as a real project's
// has (a design system, providers, global styles, mocks). It shows what a fresh story page costs
// there, and what switching in place saves.
// Usage: node tools/heavy-preview.ts [modules=300]   ->  generated/heavy
//        (cd generated/heavy && npx vite --port 6712 --strictPort)
import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

const modules = Number(process.argv[2] ?? 300);
const root = path.join(import.meta.dirname, '..');
const out = path.join(root, 'generated/heavy');
rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, '.turbobook/heavy'), { recursive: true });
for (const file of ['vite.config.ts', 'tsconfig.json', 'package.json', 'index.html', 'src'])
  cpSync(path.join(root, 'host', file), path.join(out, file), { recursive: true });
// The copy is one folder deeper than the host, and so is the way to the addon outside the workspace.
writeFileSync(
  path.join(out, 'vite.config.ts'),
  readFileSync(path.join(out, 'vite.config.ts'), 'utf8').replace(
    "'../outside-addon/",
    "'../../outside-addon/",
  ),
);
// The host's packages, linked one by one: the folder itself is this project's own, so its dev server
// and the host's can run at the same time without sharing a cache.
mkdirSync(path.join(out, 'node_modules'));
for (const name of readdirSync(path.join(root, 'host/node_modules'))) {
  if (name !== '.cache' && name !== '.vite')
    symlinkSync(path.join(root, 'host/node_modules', name), path.join(out, 'node_modules', name));
}

// A tree: every module imports the two after it, and does a little work when it is evaluated.
for (let i = 0; i < modules; i++) {
  const children = [2 * i + 1, 2 * i + 2].filter((child) => child < modules);
  writeFileSync(
    path.join(out, `.turbobook/heavy/m${i}.ts`),
    `${children.map((child) => `import { tokens as t${child} } from './m${child}';`).join('\n')}
export const tokens: Record<string, string> = { ${children.map((child) => `...t${child}`).join(', ')} };
for (let n = 0; n < 20; n++) tokens['m${i}-' + n] = '#' + ((${i} * 2654435761 + n * 40503) >>> 8).toString(16).padStart(6, '0');
`,
  );
}
writeFileSync(
  path.join(out, '.turbobook/preview.tsx'),
  `${readFileSync(path.join(root, 'host/.turbobook/preview.tsx'), 'utf8')}
import { tokens } from './heavy/m0';
Object.assign(globalThis, { __tokens: tokens });
`,
);
console.log(
  `generated a preview file with ${modules} modules behind it in ${path.relative(root, out)}`,
);
