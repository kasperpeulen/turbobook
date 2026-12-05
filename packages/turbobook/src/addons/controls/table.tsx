// Storybook's args table: a row per arg with its name, description, type, default and control,
// in sections that fold. It is given rows and args and reports changes; where args live is not its business.
import { memo, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  Button,
  CheckIcon,
  ChevronSmallDownIcon,
  ChevronSmallRightIcon,
  cn,
  CopyIcon,
  DocumentIcon,
  meets,
  sameArg,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  UndoIcon,
  useCopy,
  type Args,
  type Globals,
} from 'turbobook/manager';

import { ControlFor } from './controls.tsx';
import type { Row } from './rows.ts';

type Props = {
  rows: Row[];
  /** The story's own args, as far as they are known: also those of rows that are not shown, which a condition can still ask for. */
  own: Args;
  /** The args that replace the story's own. */
  args: Args;
  /** A row can depend on a global (`if: { global }`). */
  globals: Globals;
  onChange: (name: string, value: unknown) => void;
  onReset: () => void;
  /**
   * The story's code as it is now, where the table stands under it (the Controls panel): the table
   * has a button that copies it, and `edited` says Reset has code to put back too.
   */
  code?: string;
  edited?: boolean;
};

/**
 * The table follows the width it is given, not the window: the panel can be wide and short at the
 * bottom or narrow and tall on the right. Wide, a row is name, description, default, control. Under
 * 768 px the description and the default go; under 448 px the control moves below the name.
 */
const cell = 'border-border border-t px-[15px] py-2.5 align-top first:pl-5 last:pr-5';
/** The description and the default: only where there is room for four columns. */
const detail = '@max-3xl:hidden';
/** The name and the control: one above the other where there is no room for two columns. */
const stacked = '@max-md:block @max-md:w-auto @max-md:px-5';

const Chip = ({ children }: { children: ReactNode }) => (
  <code className="border-border bg-muted text-foreground/90 rounded-sm border px-[5px] py-0.5 text-[12px] leading-[13px] break-words">
    {children}
  </code>
);

/** A type or a default value, as Storybook prints it: a union is one chip per member, the first eight up front. */
function Summary({ text }: { text?: string }) {
  const [all, setAll] = useState(false);
  if (!text) return '-';
  // A type with brackets in it cannot be cut at its bars.
  const items = /[(){}[\]<>]/.test(text)
    ? [text]
    : [...new Set(text.split('|').map((item) => item.trim()))];
  return (
    <div className="flex flex-wrap items-start gap-1">
      {items.slice(0, all ? undefined : 8).map((item) => (
        <Chip key={item}>{item}</Chip>
      ))}
      {items.length > 8 && (
        <button
          type="button"
          className="text-primary px-1.5 font-mono text-[12px] leading-[19px]"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? 'Show less...' : `Show ${items.length - 8} more...`}
        </button>
      )}
    </div>
  );
}

type ArgRowProps = {
  row: Row;
  value: unknown;
  onChange: (name: string, value: unknown) => void;
  indent: boolean;
};

/**
 * A key press changes one arg, so one row renders: a row is the same while its value reads the same.
 * That is a comparison by value (`sameArg`), which React Compiler does not make: it compares by
 * reference, and a value read back from the URL is a new object that says the same. So this `memo` stays.
 */
const ArgRow = memo(
  function ArgRow({ row, value, onChange, indent }: ArgRowProps) {
    return (
      <tr data-arg={row.name} className="@max-md:block">
        <td
          className={cn(
            cell,
            stacked,
            'w-1/4 font-bold break-words @max-md:pb-1.5',
            indent && '@md:first:pl-10',
          )}
        >
          {row.name}
          {row.required && (
            <span className="text-destructive font-mono" title="Required">
              <span aria-hidden="true">*</span>
              <span className="sr-only"> (required)</span>
            </span>
          )}
        </td>
        <td className={cn(cell, detail, 'w-[35%]')}>
          {row.description && <div className="mb-1 whitespace-pre-line">{row.description}</div>}
          <Summary text={row.type} />
        </td>
        <td className={cn(cell, detail, 'w-[15%]')}>
          <Summary text={row.defaultValue} />
        </td>
        <td className={cn(cell, stacked, '@3xl:w-1/4 @max-md:border-t-0 @max-md:pt-0')}>
          {row.control ? (
            <ControlFor
              label={`Set ${row.name}`}
              control={row.control}
              value={value}
              onChange={(next) => onChange(row.name, next)}
              disabled={row.readonly}
            />
          ) : (
            '-'
          )}
        </td>
      </tr>
    );
  },
  (before, after) =>
    before.row === after.row &&
    before.onChange === after.onChange &&
    before.indent === after.indent &&
    sameArg(before.value, after.value),
);

/** Rows under a heading that folds. Without a title it is just its rows. */
function Section({
  title,
  level,
  count,
  children,
}: {
  title: string;
  level: 'category' | 'subcategory';
  count: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  if (!title) return children;
  const Chevron = open ? ChevronSmallDownIcon : ChevronSmallRightIcon;
  return (
    <>
      <tr className="bg-muted hover:bg-secondary @max-md:block">
        {/* Two cells of two columns: the second goes with the columns it spans, so the first always ends the row. */}
        <td colSpan={2} className="border-border border-t p-0 @max-md:block">
          <button
            type="button"
            className={cn(
              'flex w-full items-center gap-1.5 py-2 pr-5 pl-2.5 text-left font-bold outline-none focus-visible:ring-2 focus-visible:ring-inset',
              level === 'category' && 'text-foreground/60 text-[11px] tracking-[0.35em] uppercase',
            )}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <Chevron className="text-foreground/70 size-3 shrink-0" />
            {title}
            {!open && (
              <span className="text-muted-foreground pl-3 font-normal tracking-normal normal-case">
                {count === 1 ? '1 item' : `${count} items`}
              </span>
            )}
          </button>
        </td>
        <td colSpan={2} className={cn(detail, 'border-border border-t')} />
      </tr>
      {open && children}
    </>
  );
}

/**
 * What is done to the story as a whole, in the table's corner: copy its code, where the table has
 * it, and put the story back as its file has it.
 */
function Tools({
  code,
  changed,
  onReset,
  className,
}: {
  code?: string;
  changed: boolean;
  onReset: () => void;
  className?: string;
}) {
  const { copied, copy } = useCopy(code ?? '');
  return (
    <div className={cn('absolute top-1.5 right-2.5 flex gap-0.5', className)}>
      {code !== undefined && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={copied ? 'Copied' : 'Copy code'}
                onClick={copy}
              />
            }
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
          </TooltipTrigger>
          <TooltipContent side="left">Copy code</TooltipContent>
        </Tooltip>
      )}
      <Tooltip>
        {/* Still focusable when there is nothing to reset: the button that was just pressed keeps the focus. */}
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Reset controls"
              disabled={!changed}
              focusableWhenDisabled
              onClick={onReset}
            />
          }
        >
          <UndoIcon />
        </TooltipTrigger>
        <TooltipContent side="left">
          {code === undefined ? 'Reset controls' : 'Reset code and controls'}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

function Empty({ tools }: { tools?: ReactNode }) {
  return (
    <div
      className="bg-background relative flex h-full min-h-40 flex-col items-center justify-center gap-1 p-5 text-center text-[13px]"
      data-testid="controls"
    >
      {tools}
      <strong className="text-[14px]">This story has no controls</strong>
      <p className="text-muted-foreground m-0 max-w-[380px]">
        The component has no props to control and the story defines no <code>args</code> or{' '}
        <code>argTypes</code>.
      </p>
      <a
        className="text-primary mt-2.5 inline-flex items-center gap-1.5 no-underline hover:underline"
        href="https://storybook.js.org/docs/essentials/controls"
        target="_blank"
        rel="noreferrer"
      >
        <DocumentIcon className="size-3.5" /> Read docs
      </a>
    </div>
  );
}

export function ControlsTable({
  rows,
  own,
  args,
  globals,
  onChange,
  onReset,
  code,
  edited = false,
}: Props) {
  // The rows keep one `change` for as long as the table lives; it calls the `onChange` of the latest render.
  const latest = useRef(onChange);
  useLayoutEffect(() => void (latest.current = onChange));
  const change = (name: string, value: unknown) => latest.current(name, value);

  // What the story renders with, as far as it is known here.
  const shown = rows.filter((row) => meets(row.if, { ...own, ...args }, globals));
  const tools = (
    <Tools code={code} changed={edited || Object.keys(args).length > 0} onReset={onReset} />
  );
  // A story without controls still has its code, where the table has it.
  if (shown.length === 0) return <Empty tools={code !== undefined && tools} />;

  const heading = 'bg-muted px-[15px] py-2.5 font-bold first:pl-5 last:pr-5';
  return (
    <div className="bg-background @container min-h-full">
      <table
        className="w-full table-fixed border-collapse text-[13px] leading-5 @max-md:block"
        data-testid="controls"
      >
        <thead className="text-muted-foreground sticky top-0 z-10 text-left @max-md:block">
          <tr className="@max-md:flex">
            <th className={cn(heading, stacked, 'w-1/4 @max-md:flex-1')}>Name</th>
            <th className={cn(heading, detail, 'w-[35%]')}>Description</th>
            <th className={cn(heading, detail, 'w-[15%]')}>Default</th>
            <th className={cn(heading, stacked, 'relative @3xl:w-1/4')}>
              <span className="@max-md:invisible">Control</span>
              {tools}
            </th>
          </tr>
        </thead>
        <tbody className="@max-md:block">
          {/* The rows arrive with each section's rows together, so grouping them keeps their order. */}
          {[...Map.groupBy(shown, (row) => row.category ?? '')].map(([category, inCategory]) => (
            <Section key={category} title={category} level="category" count={inCategory.length}>
              {[...Map.groupBy(inCategory, (row) => row.subcategory ?? '')].map(
                ([subcategory, inSubcategory]) => (
                  <Section
                    key={subcategory}
                    title={subcategory}
                    level="subcategory"
                    count={inSubcategory.length}
                  >
                    {inSubcategory.map((row) => (
                      <ArgRow
                        key={row.name}
                        row={row}
                        value={row.name in args ? args[row.name] : row.value}
                        onChange={change}
                        indent={subcategory !== ''}
                      />
                    ))}
                  </Section>
                ),
              )}
            </Section>
          ))}
        </tbody>
      </table>
    </div>
  );
}
