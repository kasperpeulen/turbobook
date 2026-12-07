// For the type checker only, never run: what `meta.story` takes, a story's annotations or its render alone.
import { h } from 'vue';

import { definePreview } from './index.ts';

const Button = (props: { label: string; primary?: boolean }) => h('button', props.label);
const meta = definePreview().meta({ component: Button });

meta.story();
meta.story({ args: { label: 'Go' }, render: (args) => h(Button, args) });
meta.story(() => h(Button, { label: 'Go', primary: true }));
meta.story(() => [h(Button, { label: 'Go' }), 'and text']).extend({ args: { primary: true } });

// @ts-expect-error a story of a function has no args of its own, so its render takes none
meta.story((args: { label: string }) => h(Button, args));
// @ts-expect-error what it returns is what Vue shows
meta.story(() => ({ label: 'Go' }));
// @ts-expect-error what extends a story is annotations
meta.story().extend(() => h(Button, { label: 'Go' }));
