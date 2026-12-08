// What an addon imports as `turbobook/manager`. The addon and the core are linked as one graph, so this is
// a plain import: both get the same React and the same router, and never the host app's copies.
// It is also all an addon without a package of its own can import, so what an addon's route needs of
// the cache is passed on here.
export { useQuery, useSuspenseQuery } from '@tanstack/react-query';

export { api, read } from './read.ts';
export { useParams } from './router.tsx';
export type { LoaderArgs } from './router.tsx';
export { defineManagerAddon } from './addon.ts';
export type {
  Loader,
  ManagerAddon,
  ManagerPage,
  ManagerPanel,
  CodeTool,
  ManagerTool,
  ToolIcon,
} from './addon.ts';

export {
  useArgs,
  useEdit,
  useGlobal,
  useGlobals,
  useLinkSearch,
  usePageState,
  useSession,
  useStoryGlobal,
} from './session.ts';
export { meets, sameArg } from '../shared/conditions.ts';
export { decodeValue, isOpaque, storyPageUrl } from '../shared/contracts.ts';
export type {
  Args,
  Condition,
  Globals,
  Opaque,
  Edit,
  PageState,
  SessionState,
} from '../shared/contracts.ts';
export { useDocsComponents, useManager } from './context.tsx';
export { useOpenInEditor } from './editor.ts';
export { rerun } from './rerun.ts';
export { Source, StoryEditor, useElement } from './components/story-editor.tsx';
export type { SelectedElement } from './components/story-editor.tsx';
export { valuesOf } from '../shared/prop-values.ts';
export { exampleOf, placeOf, stepsOf } from '../shared/subcomponents.ts';
export type { Subcomponent } from '../shared/subcomponents.ts';
export { StoryFrame } from './components/story-frame.tsx';
export { Tool } from './components/tool.tsx';
export { clearStream, useReport, useStream } from './reports.ts';
export { actionCalls } from '../shared/actions.ts';
export type { Prop, StoryCode, StoryEntry } from '../shared/server-api.ts';

export { cn } from './lib/utils.ts';
export { Button } from './components/ui/button.tsx';
export { Checkbox } from './components/ui/checkbox.tsx';
export { Input } from './components/ui/input.tsx';
export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './components/ui/dropdown-menu.tsx';
export { NativeSelect, NativeSelectOption } from './components/ui/native-select.tsx';
export { RadioGroup, RadioGroupItem } from './components/ui/radio-group.tsx';
export { Slider } from './components/ui/slider.tsx';
export { Tabs, TabsContent, TabsList, TabsTrigger } from './components/ui/tabs.tsx';
export { Textarea } from './components/ui/textarea.tsx';
export { ToggleGroup, ToggleGroupItem } from './components/ui/toggle-group.tsx';
export { Tooltip, TooltipContent, TooltipTrigger } from './components/ui/tooltip.tsx';

// Storybook's icons, for an addon that does not bring its own. Only these are in the core: the whole set is 250 KB.
export {
  CheckIcon,
  ChevronSmallDownIcon,
  ChevronSmallRightIcon,
  CopyIcon,
  CrossIcon,
  DocumentIcon,
  MarkupIcon,
  PlusIcon,
  ShareAltIcon,
  SyncIcon,
  TransferIcon,
  UndoIcon,
  ZoomIcon,
  ZoomOutIcon,
  ZoomResetIcon,
} from '@storybook/icons';
