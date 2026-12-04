import { definePreview } from 'sb/react';

// The real Storybook that `pnpm compare` builds has its own copy of this file, real/.storybook/preview.ts: keep the two in step.
export default definePreview({
  parameters: {
    layout: 'padded',
  },
});
