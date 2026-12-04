// A test that fails, for a check that follows one from its run to what the manager shows: the
// mark, the counts, the lines. The project has none of its own: a story that fails on purpose is
// tagged `!test`, which has no status, and a static build does not build with a test that fails.
// So a check against a dev server writes one, which is there for as long as the check runs. A kill
// that cannot be caught (SIGKILL) leaves it: git ignores it, and the next check writes it again.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { Row } from '../packages/turbobook/src/shared/tree.ts';
import { project, projectFile } from './project.ts';

/** Its id, and the text of what it throws, which a check expects in a page's console. */
export const FAILING_TEST = 'fixture-fails-its-test--fails';
export const FAILING_TEST_SAYS = 'This test fails';

/**
 * Writes the story file into the project that is checked, in its own language (the extension of its
 * story files, and its import of the notice as Notice.stories has it), and removes it when this
 * process ends, also when it dies of an error or a signal. Resolves once the server at `base` lists the story.
 */
export async function writeAFailingTest(base: string) {
  const notices = projectFile('src/stories/Notice.stories');
  const file = path.join(project, notices.replace('Notice', 'FailsItsTest'));
  const importNotice = /^import .*\bNotice\b.* from '\.\/Notice(\.\w+)?';$/m.exec(
    readFileSync(path.join(project, notices), 'utf8'),
  )![0];
  writeFileSync(
    file,
    `// Written by tools/failing-test.ts for a check, and gone when the check ends.
import preview from '../../.turbobook/preview';
${importNotice}

const meta = preview.meta({ title: 'Fixture/Fails Its Test', component: Notice });

export const Fails = meta.story({
  play: () => {
    throw new Error('${FAILING_TEST_SAYS}, for a check of tools/.');
  },
});
`,
  );
  process.on('exit', () => rmSync(file, { force: true }));
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.once(signal, () => process.exit(1));
  const listed = async () =>
    ((await (await fetch(`${base}/api/sidebar.json`)).json()) as Row[]).some(
      ([id]) => id === FAILING_TEST,
    );
  for (const started = Date.now(); !(await listed()); await new Promise((r) => setTimeout(r, 100)))
    if (Date.now() - started > 30_000)
      throw new Error(
        `${base} does not list the story this check wrote into ${path.dirname(file)}: is it the dev server of this checkout?`,
      );
}
