// Which args of a story are functions, from what a run of the story reported: a run someone asked
// for (Vitest, outside the tab), or the run in this tab.
import type { Prepared } from 'turbobook/contracts';

export const handlersOf = (prepared?: Pick<Prepared, 'args'>) =>
  Object.entries(prepared?.args ?? {})
    .filter(([, value]) => typeof value === 'object' && value !== null && '$fn' in value)
    .map(([name]) => name);
