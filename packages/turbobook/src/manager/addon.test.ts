// The manager entries of a project, as one: what two addons may not both have.
import { describe, expect, test } from 'vitest';

import { defineReport } from '../shared/contracts.ts';
import { linkAddons, type ManagerAddon } from './addon.ts';
import { factBadge } from './components/tab-badge.tsx';
import core from './core.tsx';

const Panel = () => null;
const link = (...addons: [string, ManagerAddon][]) =>
  linkAddons({
    names: ['core', ...addons.map(([name]) => name)],
    addons: [
      { name: 'core', manager: core },
      ...addons.map(([name, manager]) => ({ name, manager })),
    ],
  });

describe('the manager entries of a project', () => {
  test('panels in the order of the addons, the pages, and the tools', () => {
    const { panels, pages, tools } = link([
      'perf',
      {
        panels: [{ name: 'perf', title: 'Performance', component: Panel }],
        tools: [{ name: 'budget', reader: 'story', title: 'Budget' }],
      },
    ]);
    expect(panels.map((panel) => [panel.addon, panel.name])).toEqual([['perf', 'perf']]);
    expect(pages.map((page) => page.path)).toEqual(['settings/about', 'settings/shortcuts']);
    expect(tools.map((tool) => [tool.name, tool.reader])).toEqual([
      ['zoom', 'manager'],
      ['backgrounds', 'story'],
      ['viewport', 'manager'],
      ['budget', 'story'],
    ]);
  });

  test('two addons with a panel, a page or a tool of one name: the message names both', () => {
    expect(() =>
      link(
        ['perf', { panels: [{ name: 'perf', title: 'Performance', component: Panel }] }],
        ['timing', { panels: [{ name: 'perf', title: 'Timing', component: Panel }] }],
      ),
    ).toThrow('The addons "perf" and "timing" both have a panel named "perf".');
    expect(() => link(['help', { pages: [{ path: 'settings/about', component: Panel }] }])).toThrow(
      'The addons "core" and "help" both have a page at "settings/about".',
    );
    expect(() =>
      link(['lines', { tools: [{ name: 'backgrounds', reader: 'story', title: 'Lines' }] }]),
    ).toThrow('The addons "core" and "lines" both have a tool named "backgrounds".');
    expect(() =>
      link([
        'twice',
        {
          tools: [
            { name: 'a', reader: 'story', title: 'A' },
            { name: 'a', reader: 'story', title: 'A again' },
          ],
        },
      ]),
    ).toThrow('The addon "twice" has two tools named "a".');
  });

  test('a panel shows a fact of an addon of the project: a report starts with the name of its addon', () => {
    expect(() =>
      link([
        'a11y',
        {
          panels: [
            {
              name: 'accessibility',
              title: 'Accessibility',
              component: Panel,
              badge: factBadge(defineReport('ally/result')),
            },
          ],
        },
      ]),
    ).toThrow(
      'The panel "accessibility" of the addon "a11y" shows the fact "ally/result", and no addon is named "ally".',
    );
    expect(
      link([
        'a11y',
        {
          panels: [
            {
              name: 'accessibility',
              title: 'Accessibility',
              component: Panel,
              badge: factBadge(defineReport('core/test')),
            },
          ],
        },
      ]).panels[0].badge?.fact?.kind,
    ).toBe('core/test');
  });
});
