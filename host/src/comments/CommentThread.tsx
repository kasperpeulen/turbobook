import './comment-thread.css';

export type Comment = {
  author: string;
  text: string;
  /** Where the comment is on its way to the server. */
  state: 'sending' | 'sent' | 'failed';
  /** What went wrong, when it failed. */
  error?: string;
};

export type CommentThreadProps = {
  /** The comments, the oldest first */
  comments: Comment[];
  /** Shows the thread to somebody who cannot write in it */
  readOnly?: boolean;
};

/** The comments under a document. One you just wrote is there before the server has it. */
export const CommentThread = ({ comments, readOnly = false }: CommentThreadProps) => (
  <ol className="comment-thread" aria-label="Comments">
    {comments.map(({ author, text, state, error }, i) => (
      <li key={i} className="comment" data-state={state}>
        <strong>{author}</strong>
        {state === 'sending' && ' · Sending…'}
        <p>{text}</p>
        {state === 'sent' && !readOnly && <button type="button">Edit</button>}
        {state === 'failed' && (
          <div className="comment-failed">
            <span>Not sent. {error}</span>
            <button type="button">Retry</button>
            <button type="button">Discard</button>
          </div>
        )}
      </li>
    ))}
  </ol>
);
