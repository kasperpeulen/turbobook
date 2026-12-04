// Which args of a story are functions, from what a run of the story reported: the run of the
// server's own browser, or the run in this tab.
import type { Prepared } from 'turbobook/contracts';

export const handlersOf = (prepared?: Pick<Prepared, 'args'>) =>
  Object.entries(prepared?.args ?? {})
    .filter(([, value]) => typeof value === 'object' && value !== null && '$fn' in value)
    .map(([name]) => name);
