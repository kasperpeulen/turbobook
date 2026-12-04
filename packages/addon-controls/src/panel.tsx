import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Input, RotateCcw, Textarea, ToggleGroup, ToggleGroupItem, Tooltip, TooltipContent, TooltipTrigger, useArgs, useLoaderData, useParams } from 'sb/manager';

import type { ControlsData, Row } from './panel.loader.ts';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The value of a control. The URL is where it lives; this keeps what the user typed, so the field
 * never waits for the URL. Values on their way to the URL are remembered: when one comes back it is
 * an echo, and anything else that shows up in the URL (a reset, a link, a reload) replaces the field.
 */
function useControlValue<T>(external: T, write: (value: T) => void, toLocal: (value: T) => any = (value) => value) {
  const [local, setLocal] = useState(() => toLocal(external));
  const [shown, setShown] = useState(external);
  const sent = useRef<unknown[]>([]);
  if (!same(external, shown)) {
    setShown(external);
    if (!sent.current.some((value) => same(value, external))) setLocal(toLocal(external));
  }
  // What came back is no longer on its way, and neither is anything sent before it.
  useEffect(() => {
    const echo = sent.current.findLastIndex((value) => same(value, shown));
    sent.current = echo >= 0 ? sent.current.slice(echo + 1) : [];
  }, [shown]);
  const change = (nextLocal: any, next: T) => {
    setLocal(nextLocal);
    sent.current.push(next);
    write(next);
  };
  return [local, change, setLocal] as const;
}

function Control({ row, external, onChange }: { row: Row; external: unknown; onChange: (value: unknown) => void }) {
  const [value, set] = useControlValue(external, onChange);
  const change = (next: unknown) => set(next, next);
  const label = `Set ${row.name}`;
  switch (row.control) {
    case 'boolean':
      return (
        <ToggleGroup
          aria-label={label}
          value={value === undefined ? [] : [String(value)]}
          onValueChange={([next]) => next !== undefined && change(next === 'true')}
          size="sm"
          spacing={0}
          className="bg-secondary h-7 rounded-full p-0.5"
        >
          {['false', 'true'].map((option) => (
            <ToggleGroupItem key={option} value={option} className="text-muted-foreground data-pressed:bg-background data-pressed:text-foreground h-6 rounded-full! px-3.5 text-[12px] font-bold capitalize data-pressed:shadow-sm">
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
      return <ObjectControl label={label} external={external} onChange={onChange} />;
    case 'text':
      return <Textarea aria-label={label} rows={1} className="min-h-8 max-w-[250px] px-2 py-1.5 font-mono text-[13px]" placeholder="Edit string..." value={(value as string) ?? ''} onChange={(event) => change(event.target.value)} />;
    default:
      return <span className="text-muted-foreground">-</span>;
  }
}

function ObjectControl({ label, external, onChange }: { label: string; external: unknown; onChange: (value: unknown) => void }) {
  const [text, set, setText] = useControlValue(external, onChange, (value) => (value === undefined ? '' : JSON.stringify(value, null, 2)));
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
        try {
          set(event.target.value, event.target.value.trim() === '' ? undefined : JSON.parse(event.target.value));
          setInvalid(false);
        } catch {
          // Not JSON yet: the field keeps the text, the story keeps its last valid value.
          setText(event.target.value);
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
  const { args, setArg, resetArgs } = useArgs();

  return (
    <table className="w-full border-collapse text-[13px]" data-testid="controls">
      <thead>
        <tr className="bg-muted text-muted-foreground text-left">
          <th className="w-[280px] px-5 py-2.5 font-bold">Name</th>
          <th className="px-5 py-2.5 font-bold">
            <div className="flex items-center justify-between">
              Control
              <Tooltip>
                <TooltipTrigger render={<Button variant="ghost" size="icon-xs" aria-label="Reset controls" onClick={resetArgs} />}>
                  <RotateCcw />
                </TooltipTrigger>
                <TooltipContent side="left">Reset controls</TooltipContent>
              </Tooltip>
            </div>
          </th>
        </tr>
      </thead>
      {/* Another story starts with fresh controls. */}
      <tbody key={storyId}>
        {rows.map((row) => (
          <tr key={row.name}>
            <Cell className="font-bold">
              <span title={[row.description, row.type].filter(Boolean).join('\n')}>{row.name}</span>
              {row.required && (
                <span className="text-destructive" title="Required">
                  *
                </span>
              )}
            </Cell>
            <Cell>
              <Control row={row} external={row.name in args ? args[row.name] : row.value} onChange={(value) => setArg(row.name, value)} />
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
