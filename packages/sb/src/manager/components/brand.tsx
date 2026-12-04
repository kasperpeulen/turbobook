import { CloseIcon } from '@storybook/icons';
import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';

import { closeDrawer } from '../layout.ts';
import { Tool } from './tool.tsx';

/** The pink of the mark. It is Storybook's pink: Turbobook is Storybook rebuilt, and should read as its kin. */
const PINK = '#FF4785';

/** The drawing of the mark, on a square of 40: a book, its spine at the left, with a bolt on its cover. */
const MARK =
  `<rect x="4" y="2" width="32" height="36" rx="6" fill="${PINK}"/>` +
  `<path d="M4 8a6 6 0 0 1 6-6h1v36h-1a6 6 0 0 1-6-6z" fill="#000" opacity=".14"/>` +
  `<path d="M25.1 7 15 21.6h6.3L19.2 33 30 17.6h-6.6z" fill="#fff"/>`;

/** The mark as a file of its own, for the tab's icon. */
export const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">${MARK}</svg>`;

/** Turbobook's mark. */
export const Mark = ({ className = 'h-full' }: { className?: string }) => (
  <svg viewBox="0 0 40 40" className={`${className} w-auto shrink-0`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: MARK }} />
);

/** Turbobook's logo: the mark and the name. `size` is its height in pixels. The name takes the colour of the text around it. */
export const Logo = ({ size = 22 }: { size?: number }) => (
  <span role="img" aria-label="Turbobook" className="inline-flex shrink-0 items-center font-bold" style={{ height: size, gap: size * 0.24, fontSize: size * 0.86, lineHeight: 1, letterSpacing: '-0.015em' }}>
    <Mark />
    <span aria-hidden="true">Turbobook</span>
  </span>
);

/** The top of the sidebar. `children` are the buttons at its right. */
export function Brand({ children }: { children?: ReactNode }) {
  return (
    <div className="flex h-[74px] shrink-0 items-center gap-1 pr-3 pl-5">
      <Link to="/" className="focus-visible:ring-ring rounded-sm outline-none focus-visible:ring-2">
        <Logo />
      </Link>
      <div className="ml-auto flex items-center gap-1">
        {children}
        {/* On a narrow screen the sidebar is a drawer, and this closes it. */}
        <Tool label="Close navigation menu" className="wide:hidden">
          <button type="button" onClick={closeDrawer}>
            <CloseIcon />
          </button>
        </Tool>
      </div>
    </div>
  );
}
