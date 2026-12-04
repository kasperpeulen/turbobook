import { useState } from 'react';

export interface NoticeProps {
  /** What the notice says */
  title?: string;
  /** Writes the details in a grey that is too light to read */
  quiet?: boolean;
  /** Puts the details on a background that fades from dark to light */
  faded?: boolean;
}

/** A message whose details open when they are asked for. */
export const Notice = ({
  title = 'Your trial ends in 3 days',
  quiet = false,
  faded = false,
}: NoticeProps) => {
  const [open, setOpen] = useState(false);
  return (
    <section
      aria-label="Notice"
      style={{
        font: '14px system-ui',
        maxWidth: 360,
        padding: 16,
        border: '1px solid #c9ced3',
        borderRadius: 8,
        background: '#fff',
        color: '#1f2328',
      }}
    >
      <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>{title}</h2>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        Details
      </button>
      {open && (
        <p
          style={{
            margin: '12px 0 0',
            padding: faded ? 8 : 0,
            color: quiet ? '#b8bcc0' : faded ? '#fff' : 'inherit',
            background: faded ? 'linear-gradient(90deg, #1f2328, #e6e8ea)' : undefined,
          }}
        >
          After that, your projects can be read and not changed, until you choose a plan.
        </p>
      )}
    </section>
  );
};
