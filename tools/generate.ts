// Generates a project with many stories, to see what the design does at scale.
// Usage: node tools/generate.ts [stories=2000]   ->  generated/large  (10 stories per component, 20 components per section)
import { cpSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const total = Number(process.argv[2] ?? 2000);
const root = path.join(import.meta.dirname, '..');
const out = path.join(root, 'generated/large');
rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, 'src'), { recursive: true });
for (const file of ['vite.config.ts', 'tsconfig.json', 'package.json', 'index.html', '.turbobook'])
  cpSync(path.join(root, 'host', file), path.join(out, file), { recursive: true });
// The copy is one folder deeper than the host, and so is the way to the addon outside the workspace:
// the config imports its Node half, the preview file its story page's half.
for (const file of ['vite.config.ts', '.turbobook/preview.tsx']) {
  const copy = path.join(out, file);
  writeFileSync(
    copy,
    readFileSync(copy, 'utf8').replaceAll(/'((?:\.\.\/)+)outside-addon\//g, "'../$1outside-addon/"),
  );
}
// The preview file imports the theme's stylesheet.
cpSync(path.join(root, 'host/src/theme.css'), path.join(out, 'src/theme.css'));
writeFileSync(
  path.join(out, 'src/main.tsx'),
  `document.getElementById('root')!.textContent = 'A generated host app.';\n`,
);
symlinkSync(path.join(root, 'host/node_modules'), path.join(out, 'node_modules'));

const variants = [
  'Default',
  'Primary',
  'Secondary',
  'Large',
  'Small',
  'Disabled',
  'WithIcon',
  'Loading',
  'Selected',
  'LongLabel',
];
const sections = [
  'Actions',
  'Data display',
  'Feedback',
  'Forms',
  'Layout',
  'Navigation',
  'Overlays',
  'Surfaces',
  'Typography',
  'Utilities',
];
const components = Math.ceil(total / variants.length);
let stories = 0;
for (let c = 0; c < components; c++) {
  const section =
    sections[Math.floor(c / 20) % sections.length] +
    (c >= 200 ? ` ${Math.floor(c / 200) + 1}` : '');
  const name = `Widget${String(c + 1).padStart(3, '0')}`;
  const dir = path.join(out, 'src', section.replace(/\W/g, ''));
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    path.join(dir, `${name}.tsx`),
    `export interface ${name}Props {
  /** The text the widget shows */
  label: string;
  /** How prominent the widget is */
  variant?: 'primary' | 'secondary' | 'ghost';
  /** How large the widget is */
  size?: 'small' | 'medium' | 'large';
  /** Whether the widget reacts to input */
  disabled?: boolean;
  /** Called when the widget is clicked */
  onClick?: () => void;
}

/** ${name} is one of ${components} generated components. */
export const ${name} = ({ label, variant = 'primary', size = 'medium', disabled = false, onClick }: ${name}Props) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    style={{
      font: \`700 \${size === 'small' ? 12 : size === 'large' ? 16 : 14}px system-ui\`,
      padding: size === 'small' ? '6px 12px' : size === 'large' ? '12px 24px' : '9px 18px',
      borderRadius: 999,
      border: variant === 'ghost' ? '1px solid #555ab9' : 0,
      background: variant === 'primary' ? '#555ab9' : variant === 'secondary' ? '#e7e8f8' : 'transparent',
      color: variant === 'primary' ? '#fff' : '#333',
      opacity: disabled ? 0.5 : 1,
    }}
  >
    {label}
  </button>
);
`,
  );
  const count = Math.min(variants.length, total - stories);
  writeFileSync(
    path.join(dir, `${name}.stories.tsx`),
    `import preview from '../../.turbobook/preview';

import { fn } from 'turbobook/test';

import { ${name} } from './${name}';

const meta = preview.meta({
  title: '${section}/${name}',
  component: ${name},
  tags: ['autodocs'],
  parameters: { layout: 'centered' },
  args: { onClick: fn() },
});
${variants
  .slice(0, count)
  .map(
    (variant, i) =>
      `\n/** The ${variant} state of ${name}. */\nexport const ${variant} = meta.story({ args: { label: '${name} ${variant}', variant: '${['primary', 'secondary', 'ghost'][i % 3]}', size: '${['medium', 'large', 'small'][i % 3]}'${variant === 'Disabled' ? ', disabled: true' : ''} } });\n`,
  )
  .join('')}`,
  );
  stories += count;
}
console.log(
  `generated ${stories} stories in ${components} components in ${path.relative(root, out)}`,
);
