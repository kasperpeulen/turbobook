// For the type checker only, never run: listing the addon in a preview file types its parameters,
// in that file, in a meta and in a story.
import { definePreview } from '@turbobook/react';

import a11y from './preview.ts';

const preview = definePreview({
  addons: [a11y()],
  parameters: { a11y: { test: 'error' }, layout: 'centered', anything: 'of the project’s own' },
});
const meta = preview.meta({ component: () => null, parameters: { a11y: { test: 'todo' } } });
meta.story({ parameters: { a11y: { test: 'off', options: { runOnly: ['wcag2a'] } } } });

// @ts-expect-error a value the addon does not know
definePreview({ addons: [a11y()], parameters: { a11y: { test: 'sometimes' } } });
// @ts-expect-error the same in a meta
preview.meta({ component: () => null, parameters: { a11y: { test: 'sometimes' } } });
// @ts-expect-error and in a story
meta.story({ parameters: { a11y: { test: 'always' } } });
// @ts-expect-error a parameter of the core
meta.story({ parameters: { layout: 'wide' } });

// Without the addon the key is the project's own: anything goes.
definePreview({}).meta({ component: () => null, parameters: { a11y: { test: 'sometimes' } } });
