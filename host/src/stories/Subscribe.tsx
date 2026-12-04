import { useState, type SubmitEvent } from 'react';

/** Where the form keeps what was typed, so it is still there after a reload. */
export const DRAFT = 'app:subscribe-draft';

export interface SubscribeProps {
  /** What the button says */
  label?: string;
  /** Called with the address once the form was sent */
  onSubscribe?: (email: string) => void;
}

/** A form that takes an email address, and says so when it was sent. It opens with the draft it saved. */
export const Subscribe = ({ label = 'Subscribe', onSubscribe }: SubscribeProps) => {
  const [email, setEmail] = useState(() => localStorage.getItem(DRAFT) ?? '');
  const [state, setState] = useState<'open' | 'sending' | 'sent'>('open');
  const [problem, setProblem] = useState('');

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setProblem('Enter an email address.');
    setProblem('');
    setState('sending');
    // As a request to a server would: the answer comes a moment later.
    setTimeout(() => {
      setState('sent');
      onSubscribe?.(email);
    }, 150);
  };

  return (
    <form
      aria-label="Newsletter"
      noValidate
      onSubmit={submit}
      style={{ font: '14px system-ui', display: 'grid', gap: 12, justifyItems: 'start' }}
    >
      <label>
        Email{' '}
        <input
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            localStorage.setItem(DRAFT, event.target.value);
          }}
        />
      </label>
      <button type="submit" disabled={state === 'sending'}>
        {label}
      </button>
      {problem && (
        <p role="alert" style={{ margin: 0, color: '#c23400' }}>
          {problem}
        </p>
      )}
      {state === 'sent' && (
        <p role="status" style={{ margin: 0 }}>
          Thanks! A confirmation is on its way to {email}.
        </p>
      )}
    </form>
  );
};
