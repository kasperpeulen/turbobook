// What is always there, and a project lists nothing for: the core's own declarations, and the
// features that are core. Each is in the shape an addon has, so the plugin treats this list and a
// project's `addons` alike, and what an outside addon is given is what Turbobook's own features
// are built on. The core's own endpoints are the one exception: the API is made around them (`src/server/app.ts`).

import actions from '../src/addons/actions/addon.ts';
import controls from '../src/addons/controls/addon.ts';
import docs from '../src/addons/docs/addon.ts';
import interactions from '../src/addons/interactions/addon.ts';
import type { Addon } from '../src/shared/contracts.ts';

/** The core: its settings pages and its tools (`src/manager/core.tsx`). */
const core: Addon = { name: 'core', manager: new URL('../src/manager/core.tsx', import.meta.url) };

/**
 * In the order of their tabs. What is core by the rule: with its folder gone, the contracts, the
 * play context or the index would still name it.
 */
export const BUILT_IN: Addon[] = [core, controls(), actions(), interactions(), docs()];

