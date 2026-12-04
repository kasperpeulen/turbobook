// The core's two tools that a project, a component and a story set through `parameters`, under
// Storybook's names and in Storybook's shapes, so a story moves over as it is:
//
//   parameters: { backgrounds: { options: { dark: { name: 'Dark', value: '#333' } } } }
//   globals:    { backgrounds: { value: 'dark', grid: true } }
//
//   parameters: { viewport: { options: { kindle: { name: 'Kindle', styles: { width: '600px', height: '963px' } } } } }
//   globals:    { viewport: { value: 'kindle', isRotated: true } }
//
// A global names an option by its key. What the key stands for is in the parameters, so whoever
// shows it resolves it here: the story page paints the background from its own parameters, and the
// manager sizes the frame and draws the menus from the parameters the server read from the text.
import type {
  Background,
  BackgroundsParameter,
  Json,
  Viewport,
  ViewportParameter,
} from './contracts.ts';

/** Storybook's, for a project that gives none. */
export const DEFAULT_BACKGROUNDS: Record<string, Background> = {
  light: { name: 'light', value: '#F8F8F8' },
  dark: { name: 'dark', value: '#333' },
};
/** Storybook's `MINIMAL_VIEWPORTS`, for a project that gives none. */
export const DEFAULT_VIEWPORTS: Record<string, Viewport> = {
  mobile1: { name: 'Small mobile', styles: { width: '320px', height: '568px' }, type: 'mobile' },
  mobile2: { name: 'Large mobile', styles: { width: '414px', height: '896px' }, type: 'mobile' },
  tablet: { name: 'Tablet', styles: { width: '834px', height: '1112px' }, type: 'tablet' },
  desktop: { name: 'Desktop', styles: { width: '1280px', height: '1024px' }, type: 'desktop' },
};

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/**
 * What a global says, resolved against the options: the key it names, and that option, or `unknown`
 * when the options do not have that key. A global that names nothing (the session holds none) is
 * the project's own: no option.
 */
function resolve<T>(options: Record<string, T>, value: unknown) {
  const key = typeof value === 'string' && value !== '' ? value : undefined;
  const option = key === undefined ? undefined : options[key];
  return { key, option, unknown: key !== undefined && option === undefined };
}

/** The background a story is painted with, and whether the grid is on. */
export function resolveBackground(parameter: BackgroundsParameter | undefined, global: unknown) {
  const options = parameter?.options ?? DEFAULT_BACKGROUNDS;
  const { value, grid } = record(global);
  return { options, ...resolve(options, value), grid: grid === true };
}

/** `'320px'` is 320. Another unit cannot size a frame in pixels, and is nothing. */
const pixels = (size: unknown) => {
  const found = typeof size === 'string' ? /^(\d+(?:\.\d+)?)(px)?$/.exec(size.trim()) : null;
  return found ? Number(found[1]) : undefined;
};

/**
 * The size a story's frame has. A key of the options, or a size of its own as Storybook writes it
 * in a link: `'320-480'`, width and height in pixels. Rotated, the two change places.
 */
export function resolveViewport(parameter: ViewportParameter | undefined, global: unknown) {
  const options = parameter?.options ?? DEFAULT_VIEWPORTS;
  const { value, isRotated } = record(global);
  const custom = typeof value === 'string' ? /^(\d+)-(\d+)$/.exec(value) : null;
  const found = resolve(options, value);
  const width = custom ? Number(custom[1]) : pixels(found.option?.styles.width);
  const height = custom ? Number(custom[2]) : pixels(found.option?.styles.height);
  const size =
    width !== undefined && height !== undefined
      ? isRotated === true
        ? { width: height, height: width }
        : { width, height }
      : undefined;
  return { options, ...found, unknown: found.unknown && !custom, size };
}

/** Storybook's rule for parameters: a plain object merges into the one before, key by key; anything else takes its place. */
export function mergeParameters<T>(...levels: (T | undefined)[]): T | undefined {
  const merge = (a: unknown, b: unknown): unknown => {
    if (b === undefined) return a;
    if (Object.keys(record(a)).length === 0 || record(b) !== b) return b;
    const out: Record<string, unknown> = { ...record(a) };
    for (const [key, value] of Object.entries(b as Record<string, unknown>))
      out[key] = merge(out[key], value);
    return out;
  };
  return levels.reduce<unknown>((merged, level) => merge(merged, level), undefined) as
    | T
    | undefined;
}

/**
 * A global these tools hold, from its parts. A part that is `undefined` is left out, and so is a
 * switch that is off where the project's own (`own`) is off too: off is what nothing says. An
 * object that is left empty is no global at all.
 */
export const compact = (
  global: Record<string, Json | undefined>,
  own: unknown = undefined,
): Json | undefined => {
  const kept = Object.entries(global).filter(
    ([key, value]) => value !== undefined && !(value === false && record(own)[key] !== true),
  );
  return kept.length > 0 ? (Object.fromEntries(kept) as Json) : undefined;
};
