import preview from '../../../../../.turbobook/preview.tsx';

import { Badge } from './Badge.tsx';

const meta = preview.meta({
  component: Badge,
});

export const Default = meta.story({ args: { children: 'Default' } });
export const Active = meta.story({ args: { status: 'active', children: 'Active' } });
export const Positive = meta.story({ args: { status: 'positive', children: 'Positive' } });
export const Negative = meta.story({ args: { status: 'negative', children: 'Negative' } });
export const Neutral = meta.story({ args: { status: 'neutral', children: 'Neutral' } });
export const Warning = meta.story({ args: { status: 'warning', children: 'Warning' } });
export const Critical = meta.story({ args: { status: 'critical', children: 'Critical' } });

export const Compact = meta.story({
  args: { compact: true, status: 'neutral', children: '12' },
});
