import { describe, expect, test } from 'vitest';

import { readProjectTools } from './project-tools.ts';

const read = (code: string) => readProjectTools('/project/.turbobook/preview.tsx', code, '/project');

describe('the project’s tools, read from its preview file without running it', () => {
  test('a global type with a toolbar is a tool a story reads, with its initial global as default', () => {
    const { tools, problems } = read(`
      import { definePreview } from 'turbobook/react';
      export default definePreview({
        decorators: [(Story) => <Story />],
        globalTypes: {
          theme: { description: 'The theme', toolbar: { icon: 'paintbrush', items: ['light', { value: 'dark', title: 'Dark', icon: 'moon' }], dynamicTitle: true } },
          locale: { description: 'No toolbar' },
        },
        initialGlobals: { theme: 'light', size: -1 },
      });`);
    expect(problems).toEqual([]);
    expect(tools).toEqual([
      { name: 'theme', reader: 'story', title: 'The theme', icon: 'paintbrush', items: [{ value: 'light', title: 'light' }, { value: 'dark', title: 'Dark', icon: 'moon' }], dynamicTitle: true, default: 'light' },
    ]);
  });

  test('what is not a literal is said with its line, and the other tools keep their place', () => {
    const { tools, problems } = read(`import { definePreview } from 'turbobook/react';
const THEMES = ['light', 'dark'];
export default definePreview({
  globalTypes: {
    theme: { toolbar: { title: 'Theme', items: THEMES } },
    grid: { toolbar: { title: 'Grid' } },
  },
});`);
    expect(tools.map((tool) => tool.name)).toEqual(['grid']);
    expect(problems).toEqual([{ file: '.turbobook/preview.tsx', line: 5, message: 'this is not a literal' }]);
  });

  test('a file without definePreview, or without global types, has no tools', () => {
    expect(read(`export default {};`)).toEqual({ tools: [], problems: [] });
    expect(read(`export default definePreview({ parameters: { layout: 'centered' } });`)).toEqual({ tools: [], problems: [] });
  });
});
