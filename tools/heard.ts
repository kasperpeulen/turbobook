// What a script in this folder hears from a story page, typed by the contract.
import type { ReportDef, reports, Run, Up } from '../packages/turbobook/src/shared/contracts.ts';

/**
 * Every field that any member of a union has, each optional. It is how a script reads a message
 * before it has told what kind it is: `message.value?.phase === 'played'`. A field or a value the
 * contract does not have is still a type error.
 */
export type AnyOf<Union> = {
  [Key in Union extends unknown ? keyof Union : never]?: Union extends unknown
    ? Key extends keyof Union
      ? Union[Key]
      : never
    : never;
};

/**
 * A fact as a check reads it: every field as if it were there. A check that reads one that is not
 * there fails or throws, which is what it is for.
 */
export type Whole<Fact> = Required<AnyOf<Fact>>;

type ValueOf<Def> = Def extends ReportDef<infer Value> ? Value : never;
/** The value of a report the core defines. An addon's script adds the value of its own: `Heard<CoreFact | A11yResult>`. */
export type CoreFact = ValueOf<(typeof reports)[keyof typeof reports]>;

type Said = Up extends infer Message
  ? Message extends Up
    ? Omit<Message, keyof Run | 'turbobook' | 'value'>
    : never
  : never;
/** A message of a story page (`Up`), as a host that listens on the page keeps it. */
export type Heard<Fact = CoreFact> = Run & { turbobook: 2 } & AnyOf<Said> & { value?: AnyOf<Fact> };

/** What a check script prints: its own notes, which it builds up as it goes and reads back in its checks. Not a contract, so no shape. */
export type Notes = Record<string, any>;

/** The reports of one kind among what was heard, with the value the kind's definition says they have. */
export const reportsOf = <Value, Message extends Heard<never>>(
  messages: Message[],
  def: ReportDef<Value>,
) => messages.filter((message) => message.kind === def.kind) as (Message & { value: Value })[];
/** Their values. */
export const valuesOf = <Value>(messages: Heard<never>[], def: ReportDef<Value>) =>
  reportsOf(messages, def).map((message) => message.value);
