import type { ReactElement } from 'react';

import { cn } from '../lib/utils.ts';
import { Button } from './ui/button.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip.tsx';

type Props = {
  label: string;
  /** The button or the link itself, with the icon inside. */
  children: ReactElement;
  active?: boolean;
  className?: string;
};

/** An icon button with a tooltip: what the toolbar, the panel's tab bar and the top of the sidebar are made of. */
export function Tool({ label, children, active, className }: Props) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button variant="ghost" size="icon-sm" nativeButton={children.type === 'button'} aria-label={label} aria-pressed={active} className={cn(active ? 'bg-accent text-primary hover:bg-accent hover:text-primary' : 'text-muted-foreground', className)} render={children} />
        }
      />
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}
