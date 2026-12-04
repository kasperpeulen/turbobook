import preview from '../../.turbobook/preview';
import { Swatch } from './Swatch';

const meta = preview.meta({
  title: 'Example/Swatch',
  component: Swatch,
  tags: ['autodocs'],
  // A component's own backgrounds and viewports, as Storybook takes them: the toolbar offers these
  // for every story of it, merged over the project's. This project gives none, so these take the
  // place of Storybook's defaults.
  parameters: {
    backgrounds: {
      options: {
        paper: { name: 'Paper', value: '#fdfbf7' },
        ink: { name: 'Ink', value: '#1b1c1d' },
      },
    },
    viewport: {
      options: {
        card: { name: 'Card', styles: { width: '240px', height: '320px' }, type: 'mobile' },
      },
    },
  },
});

export const Red = meta.story({ args: { color: '#ef4444', name: 'Red', height: 48 } });

export const Orange = meta.story({ args: { color: '#f97316', name: 'Orange', height: 72 } });

export const Amber = meta.story({ args: { color: '#f59e0b', name: 'Amber', height: 96 } });

export const Yellow = meta.story({ args: { color: '#eab308', name: 'Yellow', height: 120 } });

export const Lime = meta.story({ args: { color: '#84cc16', name: 'Lime', height: 48 } });

export const Green = meta.story({ args: { color: '#22c55e', name: 'Green', height: 72 } });

export const Emerald = meta.story({ args: { color: '#10b981', name: 'Emerald', height: 96 } });

export const Teal = meta.story({ args: { color: '#14b8a6', name: 'Teal', height: 120 } });

export const Cyan = meta.story({ args: { color: '#06b6d4', name: 'Cyan', height: 48 } });

export const Sky = meta.story({ args: { color: '#0ea5e9', name: 'Sky', height: 72 } });

export const Blue = meta.story({ args: { color: '#3b82f6', name: 'Blue', height: 96 } });

export const Indigo = meta.story({ args: { color: '#6366f1', name: 'Indigo', height: 120 } });

export const Violet = meta.story({ args: { color: '#8b5cf6', name: 'Violet', height: 48 } });

export const Purple = meta.story({ args: { color: '#a855f7', name: 'Purple', height: 72 } });

export const Fuchsia = meta.story({ args: { color: '#d946ef', name: 'Fuchsia', height: 96 } });

export const Pink = meta.story({ args: { color: '#ec4899', name: 'Pink', height: 120 } });

export const Rose = meta.story({ args: { color: '#f43f5e', name: 'Rose', height: 48 } });

export const Slate = meta.story({ args: { color: '#64748b', name: 'Slate', height: 72 } });

export const Gray = meta.story({ args: { color: '#6b7280', name: 'Gray', height: 96 } });

export const Zinc = meta.story({ args: { color: '#71717a', name: 'Zinc', height: 120 } });

export const Neutral = meta.story({ args: { color: '#737373', name: 'Neutral', height: 48 } });

export const Stone = meta.story({ args: { color: '#78716c', name: 'Stone', height: 72 } });

// A tag somebody wrote: the sidebar's tag filter offers it.
export const Black = meta.story({
  tags: ['monochrome'],
  args: { color: '#111111', name: 'Black', height: 96 },
});

export const White = meta.story({
  tags: ['monochrome'],
  args: { color: '#f8f8f8', name: 'White', height: 120 },
});
