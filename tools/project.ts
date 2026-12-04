// The project a check runs against, and its files. The host by default; `PROJECT` names another
// folder of the repository, an example app: `PROJECT=examples/vue PORT=6710 pnpm check`. The checks
// are the same for every project; what differs is the language of its files (`Greeting.tsx` in the
// host, `Greeting.vue` in the Vue app) and whether it has the manager's own stories.
import { existsSync } from 'node:fs';
import path from 'node:path';

/** The project's folder, from the root of the repository. */
export const PROJECT = process.env.PROJECT ?? 'host';
/** The project's folder on disk. */
export const project = path.join(import.meta.dirname, '..', PROJECT);

/**
 * A file of the project, by its path from the project's folder without its extension (or with it,
 * for a file that has the same one in every project: `Header.mdx`): the one that is there.
 * `src/stories/Greeting.stories` is `.tsx` in the host and `.ts` in the Vue app, and
 * `src/stories/Greeting` is `Greeting.tsx` or `Greeting.vue`. Its path is from the project's folder, as
 * the server names a file of the project (`/src/stories/…`, `/../../host/src/stories/…`).
 */
export function projectFile(name: string): string {
  // The React 18 app shows the host's stories: what it does not have itself is the host's, from its folder.
  for (const folder of [project, path.join(import.meta.dirname, '../host')]) {
    const extension = ['', '.tsx', '.ts', '.vue'].find(
      (extension) =>
        existsSync(path.join(folder, name + extension)) && (extension || path.extname(name)),
    );
    if (extension !== undefined) return path.relative(project, path.join(folder, name + extension));
  }
  throw new Error(
    `${PROJECT} has no file ${name}${path.extname(name) ? '' : ' (.tsx, .ts or .vue)'}.`,
  );
}

/** Whether the project at `base` has a story: only the host has the stories of the manager's own parts. */
export const hasStory = async (base: string, storyId: string) =>
  (await fetch(`${base}/api/story/${storyId}.json`)).ok;

/**
 * A file of the project as the place of a failure names it (`at /src/stories/…`): from the
 * project's folder. In dev a file outside that folder is named as Vite serves it, `/@fs/` and its
 * place on disk. A build names it from the folder all the same, `/../../host/…`, which the browser
 * reads as an address: `/host/…`.
 */
export const placeOf = (file: string, live: boolean) =>
  live && file.startsWith('..')
    ? `/@fs${path.join(project, file)}`
    : new URL(`/${file}`, 'http://localhost').pathname;
