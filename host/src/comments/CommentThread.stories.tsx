import preview from '../../.turbobook/preview';
import { CommentThread } from './CommentThread';

const meta = preview.meta({
  title: 'Example/CommentThread',
  component: CommentThread,
  args: {
    comments: [
      { author: 'Grace', text: 'Is this ready?', state: 'sent' },
      { author: 'Ada', text: 'Ship it', state: 'sent' },
    ],
  },
});

export const Default = meta.story();

/** For somebody who can read the document and not comment on it. */
export const ReadOnly = meta.story({ args: { readOnly: true } });
