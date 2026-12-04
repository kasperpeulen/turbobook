import { BottomBarIcon, CloseIcon, ExpandIcon, MenuIcon, RefreshIcon, ShareAltIcon, SidebarAltIcon, SyncIcon } from '@storybook/icons';

import { sameArg } from '../../shared/conditions.ts';
import { storyPageUrl, type Json, type StoryId, type Tool as Definition } from '../../shared/contracts.ts';
import type { Declared } from '../../shared/server-api.ts';
import { useManager } from '../context.tsx';
import { toggle, toggleFullScreen } from '../layout.ts';
import { cn } from '../lib/utils.ts';
import { rerun } from '../rerun.ts';
import { useGlobal, usePageState } from '../session.ts';
import { iconOf } from './icons.ts';
import { Tool } from './tool.tsx';
import { Button } from './ui/button.tsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from './ui/dropdown-menu.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip.tsx';

/** A tool as the toolbar draws it. `own` is what its global is while the session does not hold it: the project's own value. */
type Props = { tool: Definition; own: Json | undefined };

/** A tool without items: on or off. */
function Switch({ tool, own }: Props) {
  const [value, setGlobal] = useGlobal<boolean>(tool.global);
  const Icon = iconOf(tool.icon);
  const on = Boolean(value);
  return (
    <Tool label={tool.title} className={cn(on && 'bg-accent text-primary', !Icon && 'w-auto px-2 text-[12px] font-bold')}>
      {/* The other state. Where that is the project's own, the session lets go of the global instead. */}
      <button type="button" role="switch" aria-checked={on} onClick={() => setGlobal(on === Boolean(own) ? !on : undefined)}>
        {Icon ? <Icon /> : tool.title}
      </button>
    </Tool>
  );
}

/** A tool with items: a menu, and choosing an item sets the global to that item's value. */
function Menu({ tool, own }: Props) {
  const [value, setGlobal] = useGlobal<Json>(tool.global);
  const items = tool.items ?? [];
  const same = (item: { value: Json }, to: Json | undefined) => sameArg(item.value, to);
  const chosen = items.findIndex((item) => same(item, value));
  const changed = !sameArg(value, own);
  // `dynamicTitle`: the toolbar shows what is chosen, with that item's icon if it has one.
  const shown = tool.dynamicTitle ? items[chosen] : undefined;
  const Icon = iconOf(shown?.icon ?? tool.icon);
  const text = shown?.title ?? (!Icon && tool.title);
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  // What is on screen is part of the name: "Theme: Dark".
                  aria-label={shown ? `${tool.title}: ${shown.title}` : tool.title}
                  className={cn(changed ? 'bg-accent text-primary' : 'text-muted-foreground', text && 'w-auto gap-1.5 px-2 text-[12px] font-bold')}
                />
              }
            />
          }
        >
          {Icon && <Icon />}
          {text}
        </TooltipTrigger>
        <TooltipContent side="bottom">{tool.title}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent className="w-auto min-w-40">
        {/* A menu in which no item is the project's own value needs another way back to it. */}
        {!items.some((item) => same(item, own)) && (
          <>
            <DropdownMenuItem disabled={!changed} onClick={() => setGlobal(undefined)}>
              <RefreshIcon />
              Reset {tool.title.toLowerCase()}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        {/* An item is known by its place in the list: its value can be anything JSON can say. */}
        <DropdownMenuRadioGroup value={chosen} onValueChange={(index: number) => setGlobal(items[index].value)}>
          {items.map((item, index) => {
            const ItemIcon = iconOf(item.icon);
            return (
              <DropdownMenuRadioItem key={index} value={index} closeOnClick>
                {ItemIcon && <ItemIcon />}
                {item.title}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The two buttons about a story's frame are for a page that has a canvas. A story that does not exist has a URL, and none. */
const ON_CANVAS = 'on-canvas:inline-flex hidden';

/** The story's own page, with the args and globals it has here. */
function OpenAlone({ storyId }: { storyId: StoryId }) {
  const { basename } = useManager();
  return (
    <Tool label="Open the story page in a new tab" className={ON_CANVAS}>
      <a href={storyPageUrl(basename, usePageState(storyId))} target="_blank" rel="noreferrer">
        <ShareAltIcon />
      </a>
    </Tool>
  );
}

/**
 * The strip above every page, drawn once by the root. At the left are the tools: one list, which
 * the server knows, and every tool in it sets a global. A tool needs no code here: it is a switch
 * or a menu. At the right are the shell's own buttons, which change the layout, and before them
 * the two that are about a story's frame. So a tool is in the same place on every page.
 *
 * A button that depends on the page or on the layout exists once for every state it can be in,
 * and the stylesheet shows the one that fits. So the markup does not depend on the layout, which
 * only the browser knows.
 */
export function Toolbar({ declared: { tools, initialGlobals }, storyId }: { declared: Declared; storyId?: StoryId }) {
  return (
    <div className="turbobook-toolbar" role="toolbar" aria-label="Toolbar" data-testid="toolbar">
      <Tool label="Show sidebar" className="nav-hidden:wide:inline-flex hidden">
        <button type="button" onClick={() => toggle('nav')}>
          <MenuIcon />
        </button>
      </Tool>
      <span className="bg-border nav-hidden:wide:block mx-1 hidden h-5 w-px shrink-0" />
      {tools.map((tool) => {
        const Drawn = tool.items ? Menu : Switch;
        return <Drawn key={tool.global} tool={tool} own={initialGlobals[tool.global]} />;
      })}
      <div className="ml-auto flex items-center gap-1 pl-2">
        <Tool label="Reload story" className={ON_CANVAS}>
          <button type="button" onClick={rerun}>
            <SyncIcon />
          </button>
        </Tool>
        {storyId && <OpenAlone storyId={storyId} />}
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
