// For the type checker only, never run: what `meta.story` takes, a story's annotations or its render alone.
import { definePreview } from './index.tsx';

const Button = (props: { label: string; primary?: boolean }) => <button>{props.label}</button>;
const meta = definePreview().meta({ component: Button });

meta.story();
meta.story({ args: { label: 'Go' }, render: (args) => <Button {...args} /> });
meta.story(() => <Button label="Go" primary />);
meta.story(() => null).extend({ args: { primary: true } });

// @ts-expect-error a story of a function has no args of its own, so its render takes none
meta.story((args: { label: string }) => <Button {...args} />);
// @ts-expect-error what it returns is what React shows
meta.story(() => ({ label: 'Go' }));
// @ts-expect-error what extends a story is annotations
meta.story().extend(() => <Button label="Go" />);
