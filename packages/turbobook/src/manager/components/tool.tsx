import { cloneElement, type ReactElement } from 'react';

import { cn } from '../lib/utils.ts';
import { Button, buttonVariants } from './ui/button.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip.tsx';

type Props = {
  label: string;
  /** The button or the link itself, with the icon inside. */
  children: ReactElement<{ className?: string; 'aria-label'?: string }>;
  active?: boolean;
  className?: string;
};

/** An icon button with a tooltip: what the toolbar, the panel's tab bar and the top of the sidebar are made of. */
export function Tool({ label, children, active, className }: Props) {
  const look = cn(
    active ? 'bg-accent text-primary hover:bg-accent hover:text-primary' : 'text-muted-foreground',
    className,
  );
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          children.type === 'button' ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={label}
              aria-pressed={active}
              className={look}
              render={children}
            />
          ) : (
            // A link has the look and stays a link: as a `Button` it would be a button to a screen reader.
            cloneElement(children, {
              'aria-label': label,
              className: cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }), look),
            })
          )
        }
      />
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}
