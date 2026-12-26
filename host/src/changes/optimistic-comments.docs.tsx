import preview from '../../.turbobook/preview';
import { CommentThread } from '../comments/CommentThread';
import * as ThreadStories from '../comments/CommentThread.stories';

import './diagram.css';

/**
 * # Comments post instantly
 *
 * Posting a comment used to block the thread until the server answered:
 * 400 ms on a good day, forever on a train. A comment now shows up the
 * moment you press Enter, and settles or fails afterwards.
 *
 * @canvas {@link Sending}
 *
 * ## How it works
 *
 * A comment moves through four states. The thread draws all of them;
 * only `sent` comes from the server.
 *
 * @story {@link Flow}
 *
 * | State | What you see | Can you edit it? |
 * | --- | --- | --- |
 * | `sending` | The comment, dimmed | No |
 * | `sent` | The comment | Yes |
 * | `failed` | The comment, with **Retry** and **Discard** | Yes |
 *
 * ## When it fails
 *
 * The comment stays where you wrote it, with what went wrong.
 * Nothing you typed is lost.
 *
 * @story {@link FlowFailed}
 *
 * @canvas {@link Failed}
 *
 * Change the error or the text yourself:
 *
 * @controls {@link Failed}
 *
 * > [!WARNING]
 * > Two comments sent in a row can arrive out of order. The thread shows
 * > them in the order you wrote them; the server keeps its own. Not solved.
 *
 * Nothing changed for a thread you can only read:
 * {@link ThreadStories.ReadOnly}.
 */
const meta = preview.meta({
  title: 'Changes/Comments post instantly',
  component: CommentThread,
});

const draft = { author: 'Ada', text: 'Ship it' };

export const Sending = meta.story({
  args: { comments: [{ ...draft, state: 'sending' }] },
});

export const Failed = meta.story({
  args: { comments: [{ ...draft, state: 'failed', error: 'You are offline' }] },
});

// A diagram is a story like any other: plain TSX, drawn in a frame.
type State = 'draft' | 'sending' | 'sent' | 'failed';

/** The states of a comment, and what moves it from one to the next. `current` is marked. */
const Diagram = ({ current }: { current?: State }) => {
  const state = (name: State) => <code aria-current={name === current || undefined}>{name}</code>;
  return (
    <div className="diagram">
      {state('draft')}
      <span className="diagram-step">Enter</span>
      {state('sending')}
      <span className="diagram-step">the server has it</span>
      {state('sent')}
      <div className="diagram-loop">
        <span>Retry</span>
        <span>an error, or no network</span>
      </div>
      {state('failed')}
    </div>
  );
};

export const Flow = meta.story({ render: () => <Diagram /> });

export const FlowFailed = meta.story({ render: () => <Diagram current="failed" /> });
