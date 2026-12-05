// A small project, as the server would describe it: what the stories of the manager's parts are given.
import outline from '../../addon-outline/src/manager.tsx';
import type { ManagerTool } from '../src/manager/addon.ts';
import core from '../src/manager/core.tsx';
import type { Found, ProjectTools, Statuses } from '../src/shared/contracts.ts';
import type { StoryCode } from '../src/shared/server-api.ts';
import type { Row } from '../src/shared/tree.ts';

/** The sidebar of a project: a page of its own, a section with two components and a group, and a second section. */
export const ROWS: Row[] = [
  ['introduction--docs', 'Introduction', 'd', 0],
  ['example', 'Example', 'r', 0],
  ['example-button', 'Button', 'c', 1],
  ['example-button--docs', 'Docs', 'd', 2],
  ['example-button--primary', 'Primary', 's', 2],
  ['example-button--secondary', 'Secondary', 's', 2, ['play-fn']],
  ['example-button--large', 'Large', 's', 2, ['experimental']],
  ['example-forms', 'Forms', 'g', 1],
  ['example-forms-subscribe', 'Subscribe', 'c', 2],
  ['example-forms-subscribe--empty', 'Empty', 's', 3],
  ['example-forms-subscribe--subscribes', 'Subscribes', 's', 3, ['play-fn']],
  ['example-forms-subscribe--fails-an-assertion', 'Fails An Assertion', 's', 3, ['play-fn']],
  ['example-header', 'Header', 'c', 1],
  ['example-header--logged-in', 'Logged In', 's', 2],
  ['example-header--logged-out', 'Logged Out', 's', 2],
  ['pages', 'Pages', 'r', 0],
  ['pages-login', 'Login', 'c', 1],
  ['pages-login--default', 'Default', 's', 2, ['play-fn', 'experimental']],
];

export const STATUSES: Statuses = {
  'example-button--primary': 'success',
  'example-button--large': 'warning',
  'example-forms-subscribe--fails-an-assertion': 'error',
};

/** The toolbar as a project has it: the core's tools, an addon's switch, and a theme menu of the project's own, read from its preview file. */
export const TOOLS: ManagerTool[] = [...(core.tools ?? []), ...(outline.tools ?? [])];
export const PROJECT_TOOLS: ProjectTools = {
  tools: [
    {
      name: 'theme',
      reader: 'story',
      title: 'Theme',
      icon: 'paintbrush',
      dynamicTitle: true,
      items: [
        { value: 'light', title: 'Light', icon: 'sun' },
        { value: 'dark', title: 'Dark', icon: 'moon' },
      ],
    },
  ],
  initialGlobals: { theme: 'light' },
  problems: [],
};

/** The panels under a story: one of them has a fact to show in its tab. */
export const PANELS = [
  { name: 'controls', title: 'Controls' },
  { name: 'actions', title: 'Actions' },
  { name: 'interactions', title: 'Interactions', fact: 'core/test' },
];

/** What the runs of the project above found: a test that failed, and a finding of the accessibility check. */
export const FOUND: Found = {
  'core/test': {
    status: 'error',
    count: 1,
    storyId: 'example-forms-subscribe--fails-an-assertion',
  },
  'a11y/result': { status: 'warning', count: 1, storyId: 'example-button--large' },
};

/** A story of this Turbobook itself: a frame in a story shows its page, which is a real one. */
export const SHOWN = 'shadcn-button--variants';

/** The server's answer at `story/<id>`. */
export const story = (id: string, more: Record<string, unknown> = {}) => ({
  id,
  title: 'Example/Button',
  name: 'Primary',
  exportName: 'Primary',
  importPath: '/src/stories/Button.stories.tsx',
  componentId: 'example-button',
  tags: [],
  rev: 'fixture',
  page: `/preview/${id}/`,
  prepared: {
    name: 'Primary',
    args: { primary: true, label: 'Button', onClick: { $fn: 'onClick' } },
    argTypes: {},
    parameters: {},
    tags: [],
    globals: {},
    tested: false,
  },
  status: 'success',
  facts: {},
  ...more,
});

/** A story's code as the server sends it: the text, and that as coloured HTML. Here it has one colour. */
export const code = (text: string, edit?: StoryCode['edit']): StoryCode => ({
  text,
  ...(edit && { edit }),
  html: `<pre class="shiki" style="color:light-dark(#24292e, #ffffff);background-color:light-dark(#ffffff, #16181d)"><code>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code></pre>`,
});
