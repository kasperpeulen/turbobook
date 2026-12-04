import {
  AccessibilityIcon,
  BeakerIcon,
  BookmarkIcon,
  BrowserIcon,
  CircleHollowIcon,
  CircleIcon,
  ComponentIcon,
  ContrastIcon,
  EyeIcon,
  FlagIcon,
  GlobeIcon,
  GridIcon,
  GrowIcon,
  HeartIcon,
  LightningIcon,
  MirrorIcon,
  MobileIcon,
  MoonIcon,
  OutlineIcon,
  PaintBrushIcon,
  PhotoIcon,
  RulerIcon,
  StarIcon,
  SunIcon,
  TabletIcon,
  TimerIcon,
  UserIcon,
  ZoomIcon,
} from '@storybook/icons';

import type { IconName } from '../../shared/contracts.ts';

/**
 * The icons a tool can name. A tool is declared as data, so its icon is a name, and the manager
 * has to hold the drawing: these are the ones in the core, because the whole set is 250 KB.
 */
const ICONS: Record<IconName, typeof GridIcon> = {
  accessibility: AccessibilityIcon,
  beaker: BeakerIcon,
  bookmark: BookmarkIcon,
  browser: BrowserIcon,
  circle: CircleIcon,
  circlehollow: CircleHollowIcon,
  component: ComponentIcon,
  contrast: ContrastIcon,
  eye: EyeIcon,
  flag: FlagIcon,
  globe: GlobeIcon,
  grid: GridIcon,
  grow: GrowIcon,
  heart: HeartIcon,
  lightning: LightningIcon,
  mirror: MirrorIcon,
  mobile: MobileIcon,
  moon: MoonIcon,
  outline: OutlineIcon,
  paintbrush: PaintBrushIcon,
  photo: PhotoIcon,
  ruler: RulerIcon,
  star: StarIcon,
  sun: SunIcon,
  tablet: TabletIcon,
  timer: TimerIcon,
  user: UserIcon,
  zoom: ZoomIcon,
};

/** A project's tool is read from its preview file, which nothing type-checked against this list: a name that is not here has no icon. */
export const iconOf = (name: string | undefined) =>
  name !== undefined && Object.hasOwn(ICONS, name) ? ICONS[name as IconName] : undefined;
