// The values a prop can have, read from what the server says of it. The editor offers them while
// typing, and a control of an element of the code lists them.
import type { Prop } from './contracts.ts';

/** A value as it is written between quotes: a type says `'small'`, and an option may say it with its quotes too. */
const bare = (value: string) => value.replace(/^(['"])(.*)\1$/, '$2');

/** The values a prop can have, when they are a few strings: its options, or what its type lists (`"sm" | "lg"`). */
export function valuesOf(prop: Pick<Prop, 'options' | 'type'>): string[] | undefined {
  if (prop.options) return prop.options.map(bare);
  const members = prop.type
    .split('|')
    .map((member) => member.trim())
    .filter((member) => member !== 'undefined' && member !== 'null');
  return members.length > 0 && members.every((member) => /^(['"]).*\1$/.test(member))
    ? members.map(bare)
    : undefined;
}
