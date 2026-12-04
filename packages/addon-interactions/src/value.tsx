// How a step reads: what was called, on what and with what, written the way the author wrote it.
// The values are in the contracts' encoding, where what cannot leave the story page is a marker
// that names it: an element, a function, an instance of a class.
import { Fragment, type ReactNode } from 'react';
import type { Encoded } from 'sb/contracts';

import type { Row } from './steps.ts';

const Name = ({ children }: { children: ReactNode }) => <span className="text-primary">{children}</span>;
const Literal = ({ children }: { children: ReactNode }) => <span className="text-warning-foreground">{children}</span>;

/** The items of a list or an object, one after the other. `cut`: these are the first of them, and there were more. */
function Items<T>({ of, cut, children }: { of: T[]; cut?: boolean; children: (item: T) => ReactNode }) {
  return (
    <>
      {of.map((item, i) => (
        <Fragment key={i}>
          {i > 0 && ', '}
          {children(item)}
        </Fragment>
      ))}
      {cut && (of.length > 0 ? ', …' : '…')}
    </>
  );
}

/** An element reads as an element: `<button "Subscribe">`, its tag and the name it has for a person, or else `<p#intro.lead>`, its id and its classes. */
function Element({ named }: { named: string }) {
  const [, tag, rest] = /^([^#.\s]*)(.*)$/s.exec(named)!;
  return (
    <span className="text-purple-700 dark:text-purple-300" data-testid="element">
      {'<'}
      {tag}
      <span className="opacity-70">{rest}</span>
      {'>'}
    </span>
  );
}

/**
 * A value as a step kept it (`encodeBrief`): all of it is shown. `cut`: it is the start of a text,
 * a list or an object that the step did not keep whole, so it ends in `…`.
 */
export function Value({ value, cut }: { value: Encoded; cut?: boolean }): ReactNode {
  if (value === null) return <Literal>null</Literal>;
  if (typeof value === 'string') return <span className="text-positive-foreground">{JSON.stringify(cut ? `${value}…` : value)}</span>;
  if (typeof value !== 'object') return <Literal>{String(value)}</Literal>;
  if (Array.isArray(value)) {
    return (
      <>
        [
        <Items of={value} cut={cut}>
          {(item) => <Value value={item} />}
        </Items>
        ]
      </>
    );
  }
  if ('$cut' in value) return <Value value={value.$cut} cut />;
  if (value.$undefined === true) return <Literal>undefined</Literal>;
  if (typeof value.$date === 'string') return <Literal>{value.$date}</Literal>;
  if (typeof value.$element === 'string') return <Element named={value.$element} />;
  // A function is named after what it is: a spy among the args has the name of its arg.
  if (typeof value.$fn === 'string') return <Name>{value.$fn === 'anonymous' ? '() => {…}' : value.$fn}</Name>;
  if (typeof value.$jsx === 'string') return <span className="text-purple-700 dark:text-purple-300">{`<${value.$jsx} />`}</span>;
  // An instance is named by its class, a pattern by how it is written, and a number JSON has no word for by itself.
  if (typeof value.$instance === 'string') return <Literal>{value.$instance}</Literal>;
  // An object of the author's with a `$` key of its own is wrapped by the encoding.
  const inner = value.$escaped;
  const entries = Object.entries(typeof inner === 'object' && inner !== null && !Array.isArray(inner) ? inner : value);
  if (entries.length === 0 && !cut) return '{}';
  return (
    <>
      {'{ '}
      <Items of={entries} cut={cut}>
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

const Args = ({ values }: { values: Encoded[] }) => <Items of={values}>{(value) => <Value value={value} />}</Items>;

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

/**
 * One step as a call. A call that was made on something is written around it, as in the play
 * function: `expect(<p>).not.toHaveTextContent("Thanks!")`, `within(<div "Settings">).getByRole("button")`.
 * A `step` is its name, which the author gave it.
 */
export function Call({ step }: { step: Pick<Row, 'name' | 'args' | 'subject'> }) {
  if (step.name === 'step') {
    const [label] = step.args;
    return <span className="font-sans text-[13px]">{typeof label === 'object' && label !== null && '$cut' in label ? `${label.$cut}…` : String(label)}</span>;
  }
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
      <Name>{step.name.slice(0, dot)}</Name>(<Value value={step.subject} />)<Called name={step.name.slice(dot)} />(<Args values={step.args} />)
    </>
  );
}
