// How a step reads: what was called, on what and with what, written the way the author wrote it.
// The values are in the contracts' encoding, where what cannot leave the story page is a marker
// that names it: an element, a function, an instance of a class.
import { Fragment, type ReactNode } from 'react';
import type { Encoded } from 'turbobook/contracts';

import type { Row } from './steps.ts';

/** A list or an object shows this many of its items, and a text this many characters. A row is a line, not a dump. */
const ITEMS = 6;
const CHARACTERS = 120;

const cut = (text: string) => (text.length > CHARACTERS ? `${text.slice(0, CHARACTERS)}…` : text);

const Name = ({ children }: { children: ReactNode }) => (
  <span className="text-primary">{children}</span>
);
const Literal = ({ children }: { children: ReactNode }) => (
  <span className="text-warning-foreground">{children}</span>
);

function Items<T>({ of, children }: { of: T[]; children: (item: T) => ReactNode }) {
  return (
    <>
      {of.slice(0, ITEMS).map((item, i) => (
        <Fragment key={i}>
          {i > 0 && ', '}
          {children(item)}
        </Fragment>
      ))}
      {of.length > ITEMS && ', …'}
    </>
  );
}

/** An element reads as an element: `<button#save.primary>`, its tag, then its id and its classes. */
function Element({ selector }: { selector: string }) {
  const [, tag, rest] = /^([^#.]*)(.*)$/.exec(selector)!;
  return (
    <span className="text-purple-700 dark:text-purple-300" data-testid="element">
      {'<'}
      {tag}
      <span className="opacity-70">{rest}</span>
      {'>'}
    </span>
  );
}

export function Value({ value }: { value: Encoded }): ReactNode {
  if (value === null) return <Literal>null</Literal>;
  if (typeof value === 'string')
    return <span className="text-positive-foreground">{cut(JSON.stringify(value))}</span>;
  if (typeof value !== 'object') return <Literal>{String(value)}</Literal>;
  if (Array.isArray(value)) {
    return (
      <>
        [<Items of={value}>{(item) => <Value value={item} />}</Items>]
      </>
    );
  }
  if (value.$undefined === true) return <Literal>undefined</Literal>;
  if (typeof value.$date === 'string') return <Literal>{value.$date}</Literal>;
  if (typeof value.$element === 'string') return <Element selector={value.$element} />;
  // A function is named after what it is: a spy among the args has the name of its arg.
  if (typeof value.$fn === 'string')
    return <Name>{value.$fn === 'anonymous' ? '() => {…}' : value.$fn}</Name>;
  if (typeof value.$jsx === 'string')
    return <span className="text-purple-700 dark:text-purple-300">{`<${value.$jsx} />`}</span>;
  // An instance is named by its class, a pattern by how it is written, and a number JSON has no word for by itself.
  if (typeof value.$instance === 'string') return <Literal>{cut(value.$instance)}</Literal>;
  // An object of the author's with a `$` key of its own is wrapped by the encoding.
  const inner = value.$escaped;
  const entries = Object.entries(
    typeof inner === 'object' && inner !== null && !Array.isArray(inner) ? inner : value,
  );
  if (entries.length === 0) return '{}';
  return (
    <>
      {'{ '}
      <Items of={entries}>
        {([key, item]) => (
          <>
            <span className="text-muted-foreground">{key}: </span>
            <Value value={item} />
          </>
        )}
      </Items>
      {' }'}
    </>
  );
}

const Args = ({ values }: { values: Encoded[] }) => (
  <Items of={values}>{(value) => <Value value={value} />}</Items>
);

/** `userEvent.click`: the object as it is, the method as the thing that was called. */
function Called({ name }: { name: string }) {
  const dot = name.lastIndexOf('.');
  return (
    <>
      {name.slice(0, dot + 1)}
      <Name>{name.slice(dot + 1)}</Name>
    </>
  );
}

/** The name an author gave a `step`: its first argument, text as it is. */
const stepName = (name: unknown) => (typeof name === 'string' ? name : JSON.stringify(name));

/**
 * One step as a call. An assertion is written around what it is about, as in the play function:
 * `expect(<p>).not.toHaveTextContent("Thanks!")`. A `step` is its name, which the author gave it.
 */
export function Call({ step }: { step: Pick<Row, 'name' | 'args' | 'subject'> }) {
  if (step.name === 'step')
    return <span className="font-sans text-[13px]">{stepName(step.args[0])}</span>;
  if (step.subject === undefined) {
    return (
      <>
        <Called name={step.name} />(<Args values={step.args} />)
      </>
    );
  }
  const dot = step.name.indexOf('.');
  return (
    <>
      <Name>{step.name.slice(0, dot)}</Name>(<Value value={step.subject} />)
      <Called name={step.name.slice(dot)} />(<Args values={step.args} />)
    </>
  );
}
