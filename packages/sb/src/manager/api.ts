// What an addon imports as `sb/manager`. The core is prebuilt with its own React and its own
// router, so an addon that imports from here shares both and never touches the host app's copies.
export { data, redirect, Link, NavLink, Outlet, useLoaderData, useLocation, useNavigation, useParams, useRouteLoaderData, useSearchParams } from 'react-router';

export { useArgs, readArgs } from './args.ts';
export { useManager } from './context.tsx';
export { StoryFrame, storyUrl } from './components/story-frame.tsx';
export { clearActions, previewState } from './preview-store.ts';
export type { ActionEvent, FrameState } from './preview-store.ts';
export type { ClientLoaderArgs } from './client.tsx';
export type { AddonDefinition, Block, Inline, LoaderArgs, Opaque, Prop, RouteDefinition, ServerApi, StoryEntry } from '../shared/server-api.ts';

export { cn } from './lib/utils.ts';
export { Badge } from './components/ui/badge.tsx';
export { Button } from './components/ui/button.tsx';
export { Input } from './components/ui/input.tsx';
export { Switch } from './components/ui/switch.tsx';
export { Textarea } from './components/ui/textarea.tsx';
export { ToggleGroup, ToggleGroupItem } from './components/ui/toggle-group.tsx';
export { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './components/ui/select.tsx';
export { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './components/ui/table.tsx';
export { Tooltip, TooltipContent, TooltipTrigger } from './components/ui/tooltip.tsx';

// Icons an addon can use without bringing its own icon library.
export { ExternalLink, RotateCcw } from 'lucide-react';
