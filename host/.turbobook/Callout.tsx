// A docs component of this project's own: a note in the text of a docs page, drawn by the manager.
// Its props are data, as an MDX file writes them; what it holds is the page's own (Markdown, a
// story, the app's JSX in a frame), drawn first and handed to it as children.
import type { ReactNode } from 'react';

import './callout.css';

type Props = {
  /** `tip` is green, `warning` amber, and a `note` takes the colours of the page. */
  tone?: 'note' | 'tip' | 'warning';
  /** A word in bold before what it holds. */
  title?: string;
  children?: ReactNode;
};

export function Callout({ tone = 'note', title, children }: Props) {
  return (
    <aside className="callout" data-tone={tone} role="note" aria-label={title}>
      {title && <p className="callout-title">{title}</p>}
      {children}
    </aside>
  );
}
