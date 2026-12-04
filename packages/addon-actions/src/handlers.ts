// Which args of a story are functions, from what a run of the story reported. The server asks it
// of its own browser's run, the panel of the run in this tab.
import type { Prepared } from 'sb/contracts';

export const handlersOf = (prepared?: Pick<Prepared, 'args'>) =>
  Object.entries(prepared?.args ?? {})
    .filter(([, value]) => typeof value === 'object' && value !== null && '$fn' in value)
    .map(([name]) => name);
