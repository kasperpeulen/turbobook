import {
  AlertIcon,
  BottomBarIcon,
  CheckIcon,
  CloseIcon,
  EditorIcon,
  ExpandIcon,
  LinkIcon,
  MenuIcon,
  RefreshIcon,
  ShareAltIcon,
  SidebarAltIcon,
  SyncIcon,
} from '@storybook/icons';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { sameArg } from '../../shared/conditions.ts';
import {
  storyPageUrl,
  type Json,
  type SourceProblem,
  type StoryId,
  type Tool as DataTool,
} from '../../shared/contracts.ts';
import type { ToolIcon } from '../addon.ts';
import { useManager } from '../context.tsx';
import { useOpenInEditor } from '../editor.ts';
import { toggle, toggleFullScreen } from '../layout.ts';
import { cn } from '../lib/utils.ts';
import { story as storyOf } from '../read.ts';
import { rerun } from '../rerun.ts';
import { useGlobal, usePageState, useToolbarParameters, useTools } from '../session.ts';
import { useShortcuts } from '../shortcuts.ts';
import { Address } from './address.tsx';
import { iconOf } from './icons.ts';
import { Tool } from './tool.tsx';
import { Button } from './ui/button.tsx';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip.tsx';

/**
 * A tool as the toolbar draws it, `own`: what its value is while the session does not hold it, and
 * `locked`: what the open story sets it to itself, if it does.
 */
type Props = { tool: DataTool<ToolIcon>; own: unknown; locked?: Json };

/** An icon a tool gives, drawn: a component of its own, or a name of the manager's icon set. A name it does not know has none. */
export const drawn = (icon: ToolIcon | undefined) => {
  const Icon = typeof icon === 'string' || icon === undefined ? iconOf(icon) : icon;
  return Icon && <Icon />;
};

/** What a tool says of itself when the open story sets its global: it shows the story's value, and cannot be changed here. */
export const lockedLabel = (title: string) => `${title} is set by the story`;

/** A switch in the toolbar, as it looks: on or off. `locked`: the story sets it (`lockedLabel`). */
export function SwitchView({
  title,
  icon,
  on,
  onToggle,
  locked,
}: {
  title: string;
  /** Drawn, as `drawn` gives it. Without one the switch says its title. */
  icon?: ReactNode;
  on: boolean;
  onToggle: () => void;
  locked?: boolean;
}) {
  return (
    <Tool
      label={locked ? lockedLabel(title) : title}
      className={cn(
        on && 'bg-accent text-primary',
        !icon && 'w-auto px-2 text-[12px] font-bold',
        'aria-disabled:opacity-50',
      )}
    >
      {/* Locked, it stays in the tab order and keeps its tooltip, which says why: as Storybook's does. */}
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-disabled={locked || undefined}
        onClick={locked ? undefined : onToggle}
      >
        {icon ?? title}
      </button>
    </Tool>
  );
}

/** An item of a menu: what it says, and its icon, drawn. It is known by its place in the list, so its value can be anything. */
export type MenuItem = { title: string; icon?: ReactNode };

/**
 * A menu in the toolbar, as it looks. `chosen` is the place of the item that is chosen, or -1.
 * `changed`: the value is not the project's own. `onReset`, when there is a way back to the project's
 * own that is no item. `unknown`: the value names nothing the menu offers, which the toolbar says
 * where the tool is.
 */
export function MenuView({
  title,
  icon,
  items,
  chosen,
  onChoose,
  changed,
  onReset,
  dynamicTitle,
  unknown,
  locked,
}: {
  title: string;
  icon?: ReactNode;
  items: MenuItem[];
  chosen: number;
  onChoose: (index: number) => void;
  changed: boolean;
  onReset?: () => void;
  dynamicTitle?: boolean;
  unknown?: string;
  /** The story sets it: it shows the story's value and does not open. */
  locked?: boolean;
}) {
  // `dynamicTitle`: the toolbar shows what is chosen, with that item's icon if it has one.
  const shown = dynamicTitle ? items[chosen] : undefined;
  const shownIcon = unknown !== undefined ? <AlertIcon /> : (shown?.icon ?? icon);
  const text = shown?.title ?? (!shownIcon && title);
  // What is on screen is part of the name: "Theme: Dark".
  const label = `${
    unknown !== undefined
      ? `${title}: "${unknown}" is none of the options`
      : shown
        ? `${title}: ${shown.title}`
        : title
  }${locked ? `. ${lockedLabel(title)}` : ''}`;
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              disabled={locked}
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={label}
                  // Locked, it stays in the tab order and keeps its tooltip, which says why: as Storybook's does.
                  focusableWhenDisabled
                  className={cn(
                    'aria-disabled:opacity-50',
                    unknown !== undefined
                      ? 'text-destructive'
                      : changed
                        ? 'bg-accent text-primary'
                        : 'text-muted-foreground',
                    text && 'w-auto gap-1.5 px-2 text-[12px] font-bold',
                  )}
                />
              }
            />
          }
        >
          {shownIcon}
          {text}
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {unknown !== undefined ? label : locked ? lockedLabel(title) : title}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent className="w-auto min-w-40">
        {onReset && (
          <>
            <DropdownMenuItem disabled={!changed} onClick={onReset}>
              <RefreshIcon />
              Reset {title.toLowerCase()}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuRadioGroup value={chosen} onValueChange={(index: number) => onChoose(index)}>
          {items.map((item, index) => (
            <DropdownMenuRadioItem key={index} value={index} closeOnClick>
              {item.icon}
              {item.title}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A tool without items: on or off. */
function Switch({ tool, own, locked }: Props) {
  const [held, setGlobal] = useGlobal<boolean>(tool.name);
  const on = Boolean(locked ?? held);
  return (
    <SwitchView
      title={tool.title}
      icon={drawn(tool.icon)}
      on={on}
      locked={locked !== undefined}
      // The other state. Where that is the project's own, the session lets go of the global instead.
      onToggle={() => setGlobal(on === Boolean(own) ? !on : undefined)}
    />
  );
}

/** A tool with items: a menu, and choosing an item sets the global to that item's value. */
function Menu({ tool, own, locked }: Props) {
  const [held, setGlobal] = useGlobal<Json>(tool.name);
  const value = locked ?? held;
  const items = tool.items ?? [];
  return (
    <MenuView
      locked={locked !== undefined}
      title={tool.title}
      icon={drawn(tool.icon)}
      items={items.map((item) => ({ title: item.title, icon: drawn(item.icon) }))}
      chosen={items.findIndex((item) => sameArg(item.value, value))}
      onChoose={(index) => setGlobal(items[index].value)}
      changed={!sameArg(value, own)}
      // A menu in which no item is the project's own value needs another way back to it.
      onReset={
        items.some((item) => sameArg(item.value, own)) ? undefined : () => setGlobal(undefined)
      }
      dynamicTitle={tool.dynamicTitle}
    />
  );
}

/** The buttons about the story in the canvas are for a page that has one. A story that does not exist has a URL, and none. */
const ON_CANVAS = 'on-canvas:inline-flex hidden';

/**
 * The buttons about the story in the canvas, as Storybook has them: open it alone, copy a link to
 * it, and open its file in the editor where a server can do that. Each has its key too, which the
 * shortcuts page lists.
 */
function StoryButtons({ storyId }: { storyId: StoryId }) {
  const { basename } = useManager();
  const alone = storyPageUrl(basename, usePageState(storyId));
  const { data: story } = useQuery(storyOf(storyId));
  const open = useOpenInEditor();
  const edit = open && story && (() => open({ file: story.importPath }));
  const [copied, setCopied] = useState<'Copied' | 'Could not copy'>();
  // The manager's URL is the whole state of the page: the story, its args, its globals, the panel.
  // There is no clipboard where the page is not a secure context: a dev server on another machine's address.
  const copy = async () => {
    const said = await navigator.clipboard
      ?.writeText(window.location.href)
      .then(() => 'Copied' as const)
      .catch(() => undefined);
    setCopied(said ?? 'Could not copy');
    setTimeout(() => setCopied(undefined), 2000);
  };
  useShortcuts({
    copyStoryLink: () => void copy(),
    openInIsolation: () => window.open(alone, '_blank', 'noopener,noreferrer'),
    ...(edit && { openInEditor: edit }),
  });
  return (
    <>
      <Tool label="Open the story page in a new tab" className={ON_CANVAS}>
        <a href={alone} target="_blank" rel="noreferrer">
          <ShareAltIcon />
        </a>
      </Tool>
      <Tool label={copied ?? 'Copy story link'} className={ON_CANVAS}>
        <button type="button" onClick={() => void copy()}>
          {copied === 'Copied' ? <CheckIcon /> : <LinkIcon />}
        </button>
      </Tool>
      {edit && (
        <Tool label="Open in editor" className={ON_CANVAS}>
          <button type="button" onClick={edit}>
            <EditorIcon />
          </button>
        </Tool>
      )}
    </>
  );
}

/**
 * The strip above every page, drawn once by the root. At the left are the tools: those of the core
 * and the addons, from their manager entries, and the project's own, which the server read from its
 * preview file. Every tool sets one value, which a story or the manager reads. A tool needs no code
 * here: it is a switch or a menu. At the right are the shell's own buttons, which change the layout, and before them
 * the two that are about a story's frame. So a tool is in the same place on every page.
 *
 * A button that depends on the page or on the layout exists once for every state it can be in,
 * and the stylesheet shows the one that fits. So the markup does not depend on the layout, which
 * only the browser knows.
 */
export function Toolbar({
  storyId,
  optionsOf = storyId,
}: {
  storyId?: StoryId;
  /** The story whose parameters the tools offer: the open one, or on a docs page its component's first. */
  optionsOf?: StoryId;
}) {
  const { tools, defaults, problems: project } = useTools();
  useShortcuts({ remount: rerun });
  // The globals the open story sets itself: their tools show the story's value, and are locked.
  const set = useToolbarParameters(storyId).globals;
  // What of that story's parameters the server could not read for the toolbar, with the preview file's.
  const problems = [...project, ...useToolbarParameters(optionsOf).problems].filter(
    // The project's preview file is the story's too: each problem once.
    (problem, i, all) =>
      all.findIndex((other) => other.file === problem.file && other.line === problem.line) === i,
  );
  return (
    <div className="turbobook-toolbar" role="toolbar" aria-label="Toolbar" data-testid="toolbar">
      <div className="turbobook-tools">
        <Tool label="Show sidebar" className="nav-hidden:wide:inline-flex hidden">
          <button type="button" onClick={() => toggle('nav')}>
            <MenuIcon />
          </button>
        </Tool>
        <span className="bg-border nav-hidden:wide:block mx-1 hidden h-5 w-px shrink-0" />
        {tools.map((tool) => {
          const locked = set[tool.name];
          if ('component' in tool)
            return <tool.component key={tool.name} storyId={optionsOf} locked={locked} />;
          const Drawn = tool.items ? Menu : Switch;
          return <Drawn key={tool.name} tool={tool} own={defaults[tool.name]} locked={locked} />;
        })}
        {problems.length > 0 && <Unread problems={problems} />}
      </div>
      {storyId && <Address storyId={storyId} />}
      <div className="turbobook-tools ml-auto pl-2">
        <Tool label={'Reload story'} className={ON_CANVAS}>
          <button type="button" onClick={rerun}>
            <SyncIcon />
          </button>
        </Tool>
        {storyId && <StoryButtons storyId={storyId} />}
        <Tool label="Show addon panel" className="panel-away:wide:inline-flex hidden">
          <button type="button" onClick={() => toggle('panel')}>
            <BottomBarIcon className="panel-right:hidden" />
            <SidebarAltIcon className="panel-right:block hidden" />
          </button>
        </Tool>
        <Tool label="Enter full screen" className="wide:inline-flex full:wide:hidden hidden">
          <button type="button" onClick={toggleFullScreen}>
            <ExpandIcon />
          </button>
        </Tool>
        <Tool label="Exit full screen" className="full:wide:inline-flex hidden">
          <button type="button" onClick={toggleFullScreen}>
            <CloseIcon />
          </button>
        </Tool>
      </div>
    </div>
  );
}

/**
 * What of the project's preview file the server could not read for the toolbar: a tool there is not
 * a literal. Said where the tool would be, with the file and the line, until the file is fixed.
 */
function Unread({ problems }: { problems: SourceProblem[] }) {
  const text = problems.map(({ file, line, message }) => `${file}:${line}: ${message}`).join('\n');
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className="text-destructive inline-flex size-7 items-center justify-center"
            role="img"
            aria-label={`Tools not shown. ${text}`}
            data-testid="unread-tools"
          />
        }
      >
        <AlertIcon />
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-96 whitespace-pre-wrap">
        {`Left out of the toolbar: the server reads the toolbar from the preview file and the story file without running them, so what is there is a literal.\n${text}`}
      </TooltipContent>
    </Tooltip>
  );
}
