import { useSuspenseQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { type FactFields, type ReportDef, type Status } from '../../shared/contracts.ts';
import type { Badge } from '../addon.ts';
import { story as storyOf } from '../read.ts';
import { useReport } from '../reports.ts';
import { useParams } from '../router.tsx';

/**
 * What a tab says after its title: a count, in the colour of a status when it has one, as
 * Storybook's tabs do. Its place is there from the start, also while it says nothing, so a count
 * that arrives after the first paint moves no tab. `label` is what a screen reader hears; nothing,
 * while the badge says nothing.
 */
export function TabBadge({
  count,
  status,
  label,
}: {
  count?: number;
  status?: Status;
  label?: string;
}): ReactNode {
  const said = label !== undefined;
  return (
    <span
      className="turbobook-fact"
      data-status={status}
      data-testid={said ? 'tab-fact' : undefined}
      aria-label={label}
      aria-hidden={!said || undefined}
    >
      {count ?? ''}
    </span>
  );
}

/**
 * A badge that says a fact of the story's run: how many, and how it went. The story page of this
 * tab says it when its run has; until then it is what the server's run said, which the story's own
 * answer carries for every fact (`facts`), so it costs no request.
 */
export function factBadge(fact: ReportDef<FactFields>): Badge {
  return {
    fact,
    component: function FactBadge() {
      const { storyId } = useParams();
      const { data: story } = useSuspenseQuery(storyOf(storyId));
      const { status, count } = useReport(fact, storyId) ?? story.facts[fact.kind] ?? {};
      const said = status !== undefined || count !== undefined;
      const words = [
        count,
        status === 'success' ? 'passed' : status === 'error' ? 'failed' : status,
      ].filter((part) => part !== undefined);
      return <TabBadge count={count} status={status} label={said ? words.join(' ') : undefined} />;
    },
  };
}
