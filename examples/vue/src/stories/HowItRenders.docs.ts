import { h } from 'vue';

import preview from '../../.turbobook/preview';
import * as ButtonStories from './Button.stories';

/**
 * # How a story is drawn
 *
 * A story of this app is a Vue component with its args.
 *
 * @story {@link Drawn}
 *
 * The simplest one is {@link ButtonStories.Primary the primary button}.
 */
const meta = preview.meta({ title: 'How a story is drawn' });

export const Drawn = meta.story({
  render: () => h('p', { style: 'font: 14px system-ui' }, 'args → component → page'),
});
