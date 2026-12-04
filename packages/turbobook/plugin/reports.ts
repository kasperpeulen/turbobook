// The facts the server keeps: what the runs someone asked for reported (`tests.ts`).
// A fact is kept per story and kind, or per kind for the project, together with the revision the
// run saw. It is handed out only for that same revision, so a value of older code is never shown.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { ServerReport, StoryId } from '../src/shared/contracts.ts';

export type Reports = ReturnType<typeof createReports>;

/** `file` is where the facts outlive the server. A static build keeps them in memory only. */
export function createReports(file?: string) {
  /** By story id (`''` for the project), then by kind. */
  const facts = new Map<string, Map<string, ServerReport>>();
  const of = (storyId: StoryId | null) => facts.getOrInsertComputed(storyId ?? '', () => new Map());
  let pending: NodeJS.Timeout | undefined;
  /** The stories (`''`: the project) whose facts this process changed since it last wrote them. */
  const changed = new Set<string>();

  const read = (): ServerReport[] => {
    try {
      return JSON.parse(readFileSync(file!, 'utf8')) as ServerReport[];
    } catch {
      return [];
    }
  };
  if (file) for (const report of read()) of(report.storyId).set(report.kind, report);

  /**
   * Another process may keep the same file: a dev server, and a command line that runs stories
   * without one. So what this one writes is the file as it is now, with the stories this one
   * changed put in, and it is written whole or not at all.
   */
  const save = () => {
    clearTimeout(pending);
    pending = undefined;
    if (!file) return;
    const mine = (report: ServerReport) => changed.has(report.storyId ?? '');
    const kept = read().filter((report) => !mine(report));
    const ours = [...changed].flatMap((key) => [...(facts.get(key)?.values() ?? [])]);
    changed.clear();
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(`${file}.${process.pid}`, JSON.stringify([...kept, ...ours]));
    renameSync(`${file}.${process.pid}`, file);
  };
  const later = (storyId: StoryId | null) => {
    changed.add(storyId ?? '');
    // Written at most once a second, not once per run.
    if (file) pending ??= setTimeout(save, 1000).unref();
  };

  return {
    /** The facts of a story (`null`: of the project) that a run at this revision reported. */
    valid(storyId: StoryId | null, rev: string): Record<string, ServerReport> {
      return Object.fromEntries(
        [...(facts.get(storyId ?? '') ?? [])].filter(([, report]) => report.rev === rev),
      );
    },

    /** Every fact kept for a story, whatever revision its run saw. */
    kept: (storyId: StoryId): ServerReport[] => [...(facts.get(storyId)?.values() ?? [])],

    /** Keeps a fact in place of the one of the same story and kind. Returns whether that changed what is known. */
    put(report: ServerReport): boolean {
      const kinds = of(report.storyId);
      const before = kinds.get(report.kind);
      kinds.set(report.kind, report);
      later(report.storyId);
      return (
        before?.rev !== report.rev || JSON.stringify(before.value) !== JSON.stringify(report.value)
      );
    },

    /**
     * Keeps what one run of a story reported, in place of everything kept of that story: a fact
     * the run before reported and this one did not (its check never ran, because the story failed
     * first) is not this run's. Returns whether that changed what is known.
     */
    replace(storyId: StoryId, reports: ServerReport[]): boolean {
      const before = facts.get(storyId);
      const said = (kinds: Map<string, ServerReport> | undefined) =>
        JSON.stringify(
          [...(kinds ?? [])]
            .map(([kind, { rev, value }]) => [kind, rev, value] as const)
            .sort(([a], [b]) => (a < b ? -1 : 1)),
        );
      const kinds = new Map(reports.map((report) => [report.kind, report]));
      facts.set(storyId, kinds);
      later(storyId);
      return said(before) !== said(kinds);
    },

    /** Forgets the facts of stories that no longer exist. */
    prune(exists: (storyId: StoryId) => boolean) {
      for (const storyId of facts.keys())
        if (storyId !== '' && !exists(storyId)) {
          facts.delete(storyId);
          later(storyId);
        }
    },

    /** Writes what is pending now, for when the server stops. */
    flush: () => void (pending && save()),
  };
}
