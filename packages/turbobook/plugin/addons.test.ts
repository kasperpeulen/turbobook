// An addon's Node half, as `vite.config.ts` gives it: what the plugin takes from it, and what stops
// the server before it starts, with a message that names the addon.
import { describe, expect, test } from 'vitest';

import type { Addon } from '../src/shared/contracts.ts';
import { clientEntryModule, collectAddons } from './addons.ts';
import { BUILT_IN } from './builtin.ts';

const here = (file: string) => new URL(file, import.meta.url);
/** A file that is there: this one. */
const THERE = here('./addons.test.ts');
const collect = (...addons: Addon[]) => collectAddons([...BUILT_IN, ...addons]);

describe('the addons of a project', () => {
  test('what is core comes first, and then the project’s addons, in their order', () => {
    const found = collect({ name: 'perf', manager: THERE, api: THERE, preview: THERE });
    expect(found.names).toEqual(['core', 'controls', 'actions', 'interactions', 'docs', 'perf']);
    expect(found.managers.map((half) => half.addon)).toEqual([
      'core',
      'controls',
      'actions',
      'interactions',
      'docs',
      'perf',
    ]);
    // Endpoints: Controls, Interactions and Docs compute something in Node, and the addon does.
    expect(found.apis.map((half) => half.addon)).toEqual([
      'controls',
      'interactions',
      'docs',
      'perf',
    ]);
    expect(found.previews).toEqual([{ addon: 'perf', file: THERE.pathname }]);
  });

  test('the link imports every manager entry, with the name of its addon', () => {
    const entry = clientEntryModule(collect({ name: 'perf', manager: THERE }));
    expect(entry).toContain(`import addon5 from ${JSON.stringify(THERE.pathname)};`);
    expect(entry).toContain(`{ name: "perf", manager: addon5 }`);
  });

  test('two addons of one name stop it', () => {
    expect(() => collect({ name: 'perf' }, { name: 'perf' })).toThrow(
      'Two addons are named "perf".',
    );
    expect(() => collect({ name: 'controls' })).toThrow('Two addons are named "controls".');
  });

  test('a name is the first part of an address: lower case, and none the core answers at', () => {
    expect(() => collect({ name: 'Perf Panel' })).toThrow('An addon is named "Perf Panel".');
    expect(() => collect({ name: 'story' })).toThrow(
      'An addon is named "story", and the core answers at "api/story/…"',
    );
    // A function that was listed and not called has no name.
    expect(() => collect((() => ({ name: 'perf' })) as unknown as Addon)).toThrow(
      'Is a function listed in `addons` that was not called?',
    );
  });

  test('a module an addon names is there, and is named by its full address', () => {
    expect(() => collect({ name: 'perf', manager: here('./no-such-manager.tsx') })).toThrow(
      /The addon "perf" names its manager .*no-such-manager\.tsx, and there is no such file\./,
    );
    expect(() => collect({ name: 'perf', api: './api.ts' as unknown as URL })).toThrow(
      `The addon "perf" names its api as "./api.ts". Give the address the file that declares it has: \`new URL('./api.ts', import.meta.url)\`.`,
    );
  });
});
