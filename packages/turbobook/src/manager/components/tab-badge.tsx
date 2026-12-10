import type { ReactNode } from 'react';

import { defineReport, type FactFields, type Status } from '../../shared/contracts.ts';
import { useReport } from '../reports.ts';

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
  return (
    <span
      className="turbobook-fact"
      data-status={status}
      data-testid={label !== undefined ? 'tab-fact' : undefined}
      aria-label={label}
      aria-hidden={label === undefined || undefined}
    >
      {count ?? ''}
    </span>
  );
}

/**
 * What a tab says about its panel's fact: how many, and how it went. The story page of this tab
 * says it when its run has; until then it is what the server's run said (`known`, from the story's
 * own answer), so it costs no request.
 */
export function FactBadge({
  kind,
  storyId,
  known,
}: {
  kind: string;
  storyId: string;
  known?: FactFields;
}) {
  const { status, count } = useReport(defineReport<FactFields>(kind), storyId) ?? known ?? {};
  const said = status !== undefined || count !== undefined;
  const words = [count, status === 'success' ? 'passed' : status === 'error' ? 'failed' : status]
    .filter((part) => part !== undefined)
    .join(' ');
  return <TabBadge count={count} status={status} label={said ? words : undefined} />;
}
