import { useState } from 'react';
import { createPortal } from 'react-dom';

export interface RecorderProps {
  /** How many assertions the play function of `Long` makes */
  steps?: number;
}

/** Something for a play function to act on: two buttons that count, and a dialog that opens outside the story's element. */
export const Recorder = (_: RecorderProps) => {
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  return (
    <div style={{ font: '14px system-ui', display: 'grid', gap: 8, justifyItems: 'start' }}>
      <button onClick={() => setCount(count + 1)}>A</button>
      <button onClick={() => setCount(count + 1)}>B</button>
      {/* As a utility-class framework writes a button: its classes say nothing about which button it is. */}
      <button className="inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors" onClick={() => setCount(count + 1)}>
        Styled
      </button>
      <output aria-label="count">{count}</output>
      <button onClick={() => setOpen(true)}>Open dialog</button>
      {open &&
        createPortal(
          <div role="dialog" aria-label="Settings">
            <button onClick={() => setOpen(false)}>Close</button>
          </div>,
          document.body,
        )}
    </div>
  );
};
