import { useState } from 'react';

export interface GreetingProps {
  /** The word before the name */
  greeting?: string;
  /** Who is greeted */
  name: string;
  /** Called with the new name while it is typed */
  onRename?: (name: string) => void;
}

/** A greeting that can be edited, and a counter that only the component knows. */
export const Greeting = ({ greeting = 'Hi', name, onRename }: GreetingProps) => {
  const [typed, setTyped] = useState(name);
  const [given, setGiven] = useState(name);
  const [clicks, setClicks] = useState(0);
  // Another name from outside replaces what was typed.
  if (name !== given) {
    setGiven(name);
    setTyped(name);
  }
  return (
    <form
      style={{ font: '14px system-ui', display: 'grid', gap: 12, justifyItems: 'start' }}
      onSubmit={(event) => event.preventDefault()}
    >
      <p style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
        {greeting}, {typed}!
      </p>
      <label>
        Name{' '}
        <input
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            onRename?.(event.target.value);
          }}
        />
      </label>
      <button type="button" onClick={() => setClicks(clicks + 1)}>
        Clicked {clicks} times
      </button>
    </form>
  );
};
