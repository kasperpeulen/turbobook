// The core's two tools that a story sets through its parameters: the background with its grid,
// and the viewport. They are code, as Storybook's are: what they offer is the open story's
// `parameters.backgrounds` and `parameters.viewport`, which the server read from the text (merged
// over the preview file's), or the preview file's own on a page that is not a story's. Their globals
// are Storybook's: `backgrounds: { value, grid }` and `viewport: { value, isRotated }`, a key of the
// options. `shared/toolbar.ts` says what a key stands for, here and on the story page alike.
import {
  BrowserIcon,
  GridIcon,
  GrowIcon,
  MobileIcon,
  PhotoIcon,
  TabletIcon,
} from '@storybook/icons';

import type { Json, StoryId, ViewportType } from '../../shared/contracts.ts';
import { compact, resolveBackground, resolveViewport } from '../../shared/toolbar.ts';
import { useGlobal, useToolbarParameters, useTools } from '../session.ts';
import { MenuView, SwitchView } from './toolbar.tsx';

/** The key the project's own global names (`initialGlobals`), against which a menu is lit. */
const ownKey = (own: unknown) =>
  typeof own === 'object' && own !== null && 'value' in own ? own.value : undefined;

/** A dot in the colour of a background, as Storybook marks its items. */
const Swatch = ({ color }: { color: string }) => (
  <span
    className="inline-block size-3 shrink-0 rounded-full border border-black/10"
    style={{ background: color }}
  />
);

/** The background and the grid. `disable` takes both away, as in Storybook. */
export function Backgrounds({ storyId, locked }: { storyId?: StoryId; locked?: Json }) {
  const { parameters } = useToolbarParameters(storyId);
  const [held, setGlobal] = useGlobal<{ value?: string; grid?: boolean }>('backgrounds');
  // What the story sets itself, as `globals: { backgrounds: { value: 'dark' } }`, goes over the session's.
  const global = (locked as typeof held) ?? held;
  // The project's own (`initialGlobals`): the session holds only what differs from it.
  const own = useTools().defaults.backgrounds;
  if (parameters.backgrounds?.disable) return null;
  const { options, key, unknown, grid } = resolveBackground(parameters.backgrounds, global);
  const set = (value: string | undefined, grid: boolean) =>
    setGlobal(compact({ value, grid }, own) as typeof global);
  const entries = Object.entries(options);
  return (
    <>
      <SwitchView
        title="Grid"
        icon={<GridIcon />}
        on={grid}
        onToggle={() => set(key, !grid)}
        locked={locked !== undefined}
      />
      <MenuView
        title="Background"
        icon={<PhotoIcon />}
        // As Storybook's: the toolbar says which background is chosen.
        dynamicTitle
        items={entries.map(([, option]) => ({
          title: option.name,
          icon: <Swatch color={option.value} />,
        }))}
        chosen={entries.findIndex(([name]) => name === key)}
        onChoose={(index) => set(entries[index][0], grid)}
        changed={key !== ownKey(own)}
        // As in Storybook, the whole global: the background and the grid go back to the project's own.
        onReset={() => setGlobal(undefined)}
        unknown={unknown ? key : undefined}
        locked={locked !== undefined}
      />
    </>
  );
}

const VIEWPORT_ICONS: Partial<Record<ViewportType, typeof MobileIcon>> = {
  mobile: MobileIcon,
  tablet: TabletIcon,
  desktop: BrowserIcon,
};

/** The size of a story's frame. Only the manager reads it: the canvas gives the frame that size. */
export function Viewport({ storyId, locked }: { storyId?: StoryId; locked?: Json }) {
  const { parameters } = useToolbarParameters(storyId);
  const [held, setGlobal] = useGlobal<{ value?: string; isRotated?: boolean }>('viewport');
  const global = (locked as typeof held) ?? held;
  const own = useTools().defaults.viewport;
  if (parameters.viewport?.disable) return null;
  const { options, key, unknown } = resolveViewport(parameters.viewport, global);
  const entries = Object.entries(options);
  const set = (value: string | undefined) =>
    setGlobal(compact({ value, isRotated: global?.isRotated }, own) as typeof global);
  return (
    <MenuView
      title="Viewport"
      icon={<GrowIcon />}
      dynamicTitle
      items={entries.map(([, option]) => {
        const Icon = option.type && VIEWPORT_ICONS[option.type];
        return { title: option.name, icon: Icon && <Icon /> };
      })}
      chosen={entries.findIndex(([name]) => name === key)}
      onChoose={(index) => set(entries[index][0])}
      changed={key !== ownKey(own)}
      onReset={() => setGlobal(undefined)}
      unknown={unknown ? key : undefined}
      locked={locked !== undefined}
    />
  );
}
