// For a check that reads what a run of a story found: it asks for that run first, so what it sees
// does not depend on what ran before it. A dev server runs nothing until someone asks, and keeps what
// runs found. A static build ran its stories when it was built: its file server answers 404.
import type { RunAsk } from '../packages/turbobook/src/shared/contracts.ts';
import { projectFile } from './project.ts';

/**
 * Runs these story files of the project (by their path without the extension, as `projectFile`
 * takes them) and these stories, and resolves when the run is over: the server answers then.
 */
export async function askRun(
  base: string,
  { files = [], storyIds }: { files?: string[]; storyIds?: string[] },
) {
  const ask: RunAsk = { files: files.map(projectFile), ...(storyIds && { storyIds }) };
  const answer = await fetch(`${base}/api/tests/run.json`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(ask),
  });
  if (answer.ok || answer.status === 404) return;
  throw new Error(`The run this check asked for failed: ${answer.status} ${await answer.text()}`);
}
