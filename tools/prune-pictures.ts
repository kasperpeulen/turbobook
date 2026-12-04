// A Vitest reporter for the run that makes the pictures of the stories (`vitest run -u`, the
// workflow Pictures): it removes the pictures of stories that have none any more, because they
// were removed, renamed or tagged `!screenshot`. Vitest writes a picture and never removes one.
// A picture is kept next to its story file: `__screenshots__/<file>/<story>-<n>-<browser>-<platform>.png`.
// Usage, in host/: vitest run -u --reporter=default --reporter=../tools/prune-pictures.ts
import { existsSync, globSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

import type { Reporter, TestModule, TestRunEndReason, Vitest } from 'vitest/node';

import type { Said } from '../packages/turbobook/plugin/vitest/host.ts';

/** Vitest takes a reporter given by its file as a class. */
/** A test's name as Vitest writes it in the name of its picture: words joined by `-`, nothing but letters, digits, `_` and `-`. */
const pictureName = (name: string) =>
  name
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/-{2,}/g, '-');

export default class PrunePictures implements Reporter {
  updating = false;

  onInit(vitest: Vitest) {
    this.updating = vitest.config.update === true || vitest.config.update === 'all';
  }

  onTestRunEnd(modules: ReadonlyArray<TestModule>, _errors: unknown, reason: TestRunEndReason) {
    // Only a run that writes pictures, and that passed, says which pictures there are.
    if (!this.updating || reason !== 'passed') return;
    // Only those of this platform: a run makes the pictures of its own.
    const mine = `-${process.platform}.png`;
    const removed: string[] = [];
    const remove = (file: string) => (rmSync(file, { recursive: true }), removed.push(file));
    for (const module of modules) {
      const folder = path.join(path.dirname(module.moduleId), '__screenshots__');
      // A story file that did not run whole has not said which pictures it has.
      if (module.state() !== 'passed') continue;
      const kept = [...module.children.allTests()]
        .filter((test) => (test.meta() as { turbobook?: Said }).turbobook?.picture)
        .map((test) => `${pictureName(test.name)}-`);
      const own = path.join(folder, path.basename(module.moduleId));
      if (!existsSync(own)) continue;
      for (const name of readdirSync(own))
        if (name.endsWith(mine) && !kept.some((prefix) => name.startsWith(prefix)))
          remove(path.join(own, name));
    }
    // The folder of a story file that is gone, wherever it was in the repository: of every platform.
    const root = path.join(import.meta.dirname, '..');
    for (const folder of globSync('**/__screenshots__', {
      cwd: root,
      exclude: (name) => name === 'node_modules' || name === '.git',
    }))
      for (const name of readdirSync(path.join(root, folder)))
        if (!existsSync(path.join(root, folder, '..', name))) remove(path.join(root, folder, name));
    if (removed.length > 0)
      console.log(
        `Pictures of stories that have none any more, removed:\n  ${removed.join('\n  ')}`,
      );
  }
}
