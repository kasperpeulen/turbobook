type Size = 'small' | 'medium' | 'large';

export interface EveryControlProps {
  /** A switch */
  boolean?: boolean;
  /** A number field */
  number?: number;
  /** A slider between a minimum and a maximum */
  range?: number;
  /** A text field */
  text?: string;
  /** A color picker */
  color?: string;
  /** A date and time picker. The value is a timestamp */
  date?: number;
  /** An editor for a nested value */
  object?: { name: string; tags: string[] };
  /** A file picker. The value is a list of URLs */
  file?: string[];
  /** One of a few, stacked */
  radio?: Size;
  /** One of a few, on a line */
  inlineRadio?: Size;
  /** Several of a few, stacked */
  check?: Size[];
  /** Several of a few, on a line */
  inlineCheck?: Size[];
  /** One of many */
  select?: Size;
  /** Several of many */
  multiSelect?: Size[];
}

const names = [
  'boolean',
  'number',
  'range',
  'text',
  'color',
  'date',
  'object',
  'file',
  'radio',
  'inlineRadio',
  'check',
  'inlineCheck',
  'select',
  'multiSelect',
] as const;

/** Prints the value of each of its props: one prop for every type of control. */
export const EveryControl = (props: EveryControlProps) => (
  <table style={{ font: '14px system-ui', borderCollapse: 'collapse' }}>
    <tbody>
      {names.map((name) => (
        <tr key={name}>
          <th style={{ textAlign: 'left', padding: '2px 16px 2px 0', fontWeight: 600 }}>{name}</th>
          <td style={{ padding: '2px 0' }}>
            <code>
              {name === 'date' && props.date !== undefined
                ? new Date(props.date).toISOString()
                : (JSON.stringify(props[name]) ?? 'undefined')}
            </code>
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);
