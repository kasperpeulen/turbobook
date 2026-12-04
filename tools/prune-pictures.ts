// A Vitest reporter for the run that makes the pictures of the stories (`vitest run -u`, the
// workflow Pictures): it removes the pictures of stories that have none any more, because they
// were removed, renamed or tagged `!screenshot`. Vitest writes a picture and never removes one.
// A picture is kept next to its story file: `__screenshots__/<file>/<story>-<n>-<browser>-<platform>.png`.
// Usage, in host/: vitest run -u --reporter=default --reporter=../tools/prune-pictures.ts
import { existsSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

import type { Reporter, TestModule, Vitest } from 'vitest/node';

import type { Said } from '../packages/turbobook/plugin/vitest/host.ts';

/** Vitest takes a reporter given by its file as a class. */
export default class PrunePictures implements Reporter {
  updating = false;

  onInit(vitest: Vitest) {
    this.updating = vitest.config.update === true || vitest.config.update === 'all';
  }

  onTestRunEnd(modules: ReadonlyArray<TestModule>) {
    // Only a run that writes pictures says which pictures there are.
    if (!this.updating) return;
    // Only those of this platform: a run makes the pictures of its own.
    const mine = `-${process.platform}.png`;
    const removed: string[] = [];
    const remove = (file: string) => (rmSync(file, { recursive: true }), removed.push(file));
    const folders = new Set<string>();
    for (const module of modules) {
      const folder = path.join(path.dirname(module.moduleId), '__screenshots__');
      folders.add(folder);
      // A story file of which a test failed, or that did not load, has not said which pictures it has.
      if (!module.ok()) continue;
      const kept = [...module.children.allTests()]
        .filter((test) => (test.meta() as { turbobook?: Said }).turbobook?.picture)
        .map((test) => `${test.name}-`);
      const own = path.join(folder, path.basename(module.moduleId));
      if (!existsSync(own)) continue;
      for (const name of readdirSync(own))
        if (name.endsWith(mine) && !kept.some((prefix) => name.startsWith(prefix)))
          remove(path.join(own, name));
    }
    // The folder of a story file that is gone.
    for (const folder of folders)
      for (const name of existsSync(folder) ? readdirSync(folder) : [])
        if (!existsSync(path.join(path.dirname(folder), name))) remove(path.join(folder, name));
    if (removed.length > 0)
      console.log(
        `Pictures of stories that have none any more, removed:\n  ${removed.join('\n  ')}`,
      );
  }
}
