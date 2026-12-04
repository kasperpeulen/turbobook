// What an addon imports as `sb/manager`. The addon and the core are linked as one graph, so this is
// a plain import: both get the same React and the same router, and never the host app's copies.
export { data, redirect, Link, NavLink, Outlet, useLoaderData, useLocation, useNavigation, useParams, useRouteLoaderData, useSearchParams } from 'react-router';

export { useArgs, readArgs } from './args.ts';
export { useManager } from './context.tsx';
export { StoryFrame, storyUrl } from './components/story-frame.tsx';
export { Tool } from './components/tool.tsx';
export { Toolbar } from './components/toolbar.tsx';
export { clearActions, previewState } from './preview-store.ts';
export type { ActionEvent, FrameState } from './preview-store.ts';
export type { ClientLoaderArgs } from './client.tsx';
export type { AddonDefinition, Block, Inline, LoaderArgs, Opaque, Prop, RouteDefinition, ServerApi, StoryEntry } from '../shared/server-api.ts';

export { cn } from './lib/utils.ts';
export { Button } from './components/ui/button.tsx';
export { Input } from './components/ui/input.tsx';
export { Textarea } from './components/ui/textarea.tsx';
export { ToggleGroup, ToggleGroupItem } from './components/ui/toggle-group.tsx';
export { Tooltip, TooltipContent, TooltipTrigger } from './components/ui/tooltip.tsx';

// Storybook's icons, for an addon that does not bring its own. Only these are in the core: the whole set is 250 KB.
export { ShareAltIcon, UndoIcon } from '@storybook/icons';
