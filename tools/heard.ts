// What a script in this folder hears from a story page, typed by the contract. Types only.
import type { ReportDef, reports, Run, Up } from '../packages/turbobook/src/shared/contracts.ts';

/**
 * Every field that any member of a union has, each optional. It is how a script reads a message
 * before it has told what kind it is: `message.value?.phase === 'played'`. A field or a value the
 * contract does not have is still a type error.
 */
export type AnyOf<Union> = { [Key in Union extends unknown ? keyof Union : never]?: Union extends unknown ? (Key extends keyof Union ? Union[Key] : never) : never };

type ValueOf<Def> = Def extends ReportDef<infer Value> ? Value : never;
/** The value of a report the core defines. An addon's script adds the value of its own: `Heard<CoreFact | A11yResult>`. */
export type CoreFact = ValueOf<(typeof reports)[keyof typeof reports]>;

type Said = Up extends infer Message ? (Message extends Up ? Omit<Message, keyof Run | 'turbobook' | 'value'> : never) : never;
/** A message of a story page (`Up`), as a host that listens on the page keeps it. */
export type Heard<Fact = CoreFact> = Run & { turbobook: 2 } & AnyOf<Said> & { value?: AnyOf<Fact> };

/** What a check script prints: its own notes, which it builds up as it goes and reads back in its checks. Not a contract, so no shape. */
export type Notes = Record<string, any>;
