import { useState, type ReactNode } from 'react';
import { Button, Input, RotateCcw, Textarea, ToggleGroup, ToggleGroupItem, Tooltip, TooltipContent, TooltipTrigger, useArgs, useLoaderData, useParams } from 'sb/manager';

import type { ControlsData, Row } from './panel.loader.ts';

/**
 * A control keeps what the user typed in its own state, so the field never waits for anything.
 * The same value goes into the URL, and the URL is what the story is rendered from.
 */
function Control({ row, initial, onChange }: { row: Row; initial: unknown; onChange: (value: unknown) => void }) {
  const [value, setValue] = useState(initial);
  const change = (next: unknown) => {
    setValue(next);
    onChange(next);
  };
  const label = `Set ${row.name}`;

  switch (row.control) {
    case 'boolean':
      return (
        <ToggleGroup
          aria-label={label}
          value={value === undefined ? [] : [String(value)]}
          onValueChange={([next]) => next !== undefined && change(next === 'true')}
          variant="outline"
          size="sm"
          spacing={0}
          className="bg-secondary rounded-full p-0.5"
        >
          {['false', 'true'].map((option) => (
            <ToggleGroupItem key={option} value={option} className="data-pressed:bg-background h-6 rounded-full border-0 px-3 text-[12px] font-bold capitalize data-pressed:shadow-sm">
              {option}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      );
    case 'number':
      return <Input aria-label={label} type="number" className="h-8 max-w-[250px] text-[13px]" value={(value as number) ?? ''} onChange={(event) => change(event.target.value === '' ? undefined : Number(event.target.value))} />;
    case 'color':
      return (
        <label className="border-input bg-background focus-within:ring-ring flex h-8 max-w-[250px] items-center gap-2 rounded-md border px-2 focus-within:ring-2">
          <input type="color" aria-label={`${label} with the color picker`} className="size-4 shrink-0 cursor-pointer rounded-sm border-0 bg-transparent p-0" value={/^#[0-9a-f]{6}$/i.test(String(value)) ? String(value) : '#ffffff'} onChange={(event) => change(event.target.value)} />
          <input aria-label={label} className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-[13px] outline-none" placeholder="Choose color..." value={(value as string) ?? ''} onChange={(event) => change(event.target.value || undefined)} />
        </label>
      );
    case 'radio':
    case 'select':
      return (
        <div role="radiogroup" aria-label={label} className="flex flex-col gap-2 py-0.5">
          {row.options?.map((option) => (
            <label key={option} className="flex cursor-pointer items-center gap-2 text-[13px]">
              <input type="radio" className="accent-primary size-3.5" name={`control-${row.name}`} checked={value === option} onChange={() => change(option)} />
              {option}
            </label>
          ))}
        </div>
      );
    case 'object':
      return <ObjectControl label={label} initial={initial} onChange={onChange} />;
    case 'text':
      return <Textarea aria-label={label} rows={1} className="min-h-8 max-w-[250px] px-2 py-1.5 font-mono text-[13px]" placeholder="Edit string..." value={(value as string) ?? ''} onChange={(event) => change(event.target.value)} />;
    default:
      return <span className="text-muted-foreground">-</span>;
  }
}

function ObjectControl({ label, initial, onChange }: { label: string; initial: unknown; onChange: (value: unknown) => void }) {
  const [text, setText] = useState(() => (initial === undefined ? '' : JSON.stringify(initial, null, 2)));
  const [invalid, setInvalid] = useState(false);
  return (
    <Textarea
      aria-label={label}
      aria-invalid={invalid}
      rows={3}
      className="max-w-[400px] px-2 py-1.5 font-mono text-[13px]"
      placeholder="Edit JSON..."
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        try {
          onChange(event.target.value.trim() === '' ? undefined : JSON.parse(event.target.value));
          setInvalid(false);
        } catch {
          setInvalid(true);
        }
      }}
    />
  );
}

const Cell = ({ children, className = '' }: { children: ReactNode; className?: string }) => <td className={`border-border border-t px-5 py-2.5 align-top ${className}`}>{children}</td>;

export default function ControlsPanel() {
  const { rows } = useLoaderData() as ControlsData;
  const { storyId } = useParams();
  const { resetArgs } = useArgs();
  // Resetting gives every control a fresh start, and so does another story.
  const [resets, setResets] = useState(0);
  const reset = () => {
    resetArgs();
    setResets((count) => count + 1);
  };
  return <ControlsTable key={`${storyId}:${resets}`} rows={rows} wasReset={resets > 0} onReset={reset} />;
}

function ControlsTable({ rows, wasReset, onReset }: { rows: Row[]; wasReset: boolean; onReset: () => void }) {
  const { args, setArg } = useArgs();
  // The values the controls start from. After a reset the URL still holds the old args for a moment.
  const [initial] = useState(() => (wasReset ? {} : args));

  return (
    <table className="w-full border-collapse text-[13px]" data-testid="controls">
      <thead>
        <tr className="bg-muted text-muted-foreground text-left">
          <th className="w-[280px] px-5 py-2.5 font-bold">Name</th>
          <th className="px-5 py-2.5 font-bold">Description</th>
          <th className="w-[140px] px-5 py-2.5 font-bold">Default</th>
          <th className="w-[36%] px-5 py-2.5 font-bold">
            <div className="flex items-center justify-between">
              Control
              <Tooltip>
                <TooltipTrigger render={<Button variant="ghost" size="icon-xs" aria-label="Reset controls" onClick={onReset} />}>
                  <RotateCcw />
                </TooltipTrigger>
                <TooltipContent side="left">Reset controls</TooltipContent>
              </Tooltip>
            </div>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.name}>
            <Cell className="font-bold">
              {row.name}
              {row.required && (
                <span className="text-destructive" title="Required">
                  *
                </span>
              )}
            </Cell>
            <Cell>
              {row.description && <div className="mb-1">{row.description}</div>}
              <code className="border-border bg-muted text-muted-foreground rounded-sm border px-1 py-0.5 text-[12px]">{row.type}</code>
            </Cell>
            <Cell>{row.defaultValue ? <code className="border-border bg-muted text-muted-foreground rounded-sm border px-1 py-0.5 text-[12px]">{row.defaultValue}</code> : '-'}</Cell>
            <Cell>
              <Control row={row} initial={row.name in initial ? initial[row.name] : row.value} onChange={(value) => setArg(row.name, value)} />
            </Cell>
          </tr>
        ))}
        {rows.length === 0 && (
          <tr>
            <Cell className="text-muted-foreground">This story has no args, and its component has no props to control.</Cell>
          </tr>
        )}
      </tbody>
    </table>
  );
}
