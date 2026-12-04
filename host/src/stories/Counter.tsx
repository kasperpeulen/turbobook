import { useState } from 'react';

export interface CounterProps {
  /** What the button says before the number */
  label?: string;
  /** The number it starts at */
  start?: number;
}

/** A button that counts its clicks. */
export const Counter = ({ label = 'Count', start = 0 }: CounterProps) => {
  const [count, setCount] = useState(start);
  return (
    <button
      type="button"
      style={{ font: '14px system-ui', padding: '6px 12px' }}
      onClick={() => setCount(count + 1)}
    >
      {label}: {count}
    </button>
  );
};
